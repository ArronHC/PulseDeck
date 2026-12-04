package cmd

import (
	"context"
	"fmt"
	"net"
	"os"
	"os/signal"
	"path/filepath"
	"runtime/debug"
	"strings"
	"syscall"
	"time"

	"github.com/komari-monitor/komari/cmd/flags"
	"github.com/komari-monitor/komari/internal/desktop"
	"github.com/komari-monitor/komari/internal/lifecycle"
	"github.com/komari-monitor/komari/internal/localmode"
	logger "github.com/komari-monitor/komari/utils/log"
	"github.com/spf13/cobra"
)

var DesktopCmd = &cobra.Command{
	Use:   "desktop",
	Short: "Start PulseDeck with native desktop window and system tray",
	Long:  `Start PulseDeck in local desktop mode with a lightweight WebView2 window and Windows system tray.`,
	Run: func(cmd *cobra.Command, args []string) {
		RunDesktop()
	},
}

func init() {
	RootCmd.AddCommand(DesktopCmd)
}

// RunDesktop launches PulseDeck as a standalone local desktop application:
// single-instance lock, portable working directory, automatic local first-run
// setup, loopback-only default listener, native WebView2 window, and tray icon.
func RunDesktop() {
	if !desktop.Supported() {
		logger.Warnf("desktop", "Native desktop window is only supported on Windows; starting in local HTTP mode instead.")
		flags.LocalMode = true
		RunServer()
		return
	}

	desktop.ResetStartupTrace()
	desktop.TraceStartup("run-desktop:enter")

	defer func() {
		if r := recover(); r != nil {
			detail := fmt.Sprintf("Panic: %v\n\n%s", r, string(debug.Stack()))
			desktop.TraceStartup(fmt.Sprintf("panic: %v", r))
			logPath := writeDesktopCrashLog(detail)
			desktop.ShowErrorDialog(
				"PulseDeck 启动失败",
				fmt.Sprintf("PulseDeck 遇到未预期异常并退出：%v\n\n诊断日志：%s", r, logPath),
			)
			os.Exit(1)
		}
	}()

	guard, alreadyRunning, err := desktop.AcquireSingleInstance()
	if err != nil {
		desktop.TraceStartup(fmt.Sprintf("single-instance-warn: %v", err))
		logger.Warnf("desktop", "Single-instance check warning: %v", err)
	} else if alreadyRunning {
		desktop.TraceStartup("single-instance:already-running-signaled")
		logger.Infof("desktop", "PulseDeck is already running; brought existing window to front.")
		return
	}
	if guard != nil {
		defer guard.Release()
	}
	desktop.TraceStartup("single-instance:acquired")

	localmode.SetEnabled(resolveLocalMode(true))
	if err := applyWorkingDirectory(true); err != nil {
		desktop.TraceStartup(fmt.Sprintf("apply-workdir-error: %v", err))
		logPath := writeDesktopCrashLog(fmt.Sprintf("applyWorkingDirectory failed: %v", err))
		desktop.ShowErrorDialog(
			"PulseDeck 启动失败",
			fmt.Sprintf("工作目录初始化失败：%v\n\n诊断日志：%s", err, logPath),
		)
		os.Exit(1)
	}
	if wd, wdErr := os.Getwd(); wdErr == nil {
		desktop.TraceStartup("workdir:" + wd)
	}

	listenAddr, explicitListen := resolveListenAddr()
	desktop.TraceStartup("init-ready-app:start listen=" + listenAddr)
	app, ready, err := initReadyApp(listenAddr, false)
	if err != nil {
		desktop.TraceStartup(fmt.Sprintf("init-ready-app:error %v", err))
		logPath := writeDesktopCrashLog(fmt.Sprintf("initReadyApp(%s) failed: %v", listenAddr, err))
		desktop.ShowErrorDialog(
			"PulseDeck 启动失败",
			fmt.Sprintf("本地后端初始化失败：%v\n\n诊断日志：%s", err, logPath),
		)
		os.Exit(1)
	}
	if !ready || app == nil {
		desktop.TraceStartup("init-ready-app:not-ready")
		return
	}
	desktop.TraceStartup("init-ready-app:ok")

	// Only auto-fallback to an adjacent port when the user did not pin an
	// explicit listen address and we are binding loopback.
	allowFallback := !explicitListen && localmode.Enabled()
	actualAddr, serverErr, err := app.StartHTTP(allowFallback)
	if err != nil {
		desktop.TraceStartup(fmt.Sprintf("start-http:error %v", err))
		logPath := writeDesktopCrashLog(fmt.Sprintf("StartHTTP(%s) failed: %v", listenAddr, err))
		desktop.ShowErrorDialog(
			"PulseDeck 启动失败",
			fmt.Sprintf("本地服务端口监听失败：%v\n\n诊断日志：%s", err, logPath),
		)
		logger.Fatalf("desktop", "failed to start local HTTP server: %v", err)
	}
	desktop.TraceStartup("start-http:ok addr=" + actualAddr)

	uiURL := buildDesktopEntryURL(actualAddr)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	// Forward OS signals, restart requests, and fatal HTTP errors into UI shutdown.
	quitSig := make(chan os.Signal, 1)
	signal.Notify(quitSig, os.Interrupt, syscall.SIGTERM)
	defer signal.Stop(quitSig)

	restartRequested := false
	go func() {
		select {
		case <-ctx.Done():
			return
		case err := <-serverErr:
			logger.Errorf("desktop", "Local HTTP server stopped unexpectedly: %v", err)
			cancel()
		case reason := <-lifecycle.RestartRequests():
			logger.Infof("desktop", "Restart requested (%s); shutting down desktop host", reason)
			restartRequested = true
			cancel()
		case <-quitSig:
			cancel()
		}
	}()

	dataDir, _ := filepath.Abs("./data")
	cacheDir, _ := filepath.Abs("./cache/webview2")

	runErr := desktop.Run(ctx, desktop.Options{
		Title:       "PulseDeck",
		URL:         uiURL,
		DataDir:     dataDir,
		CacheDir:    cacheDir,
		Width:       1360,
		Height:      860,
		Debug:       strings.EqualFold(strings.TrimSpace(os.Getenv("PULSEDECK_DEVTOOLS")), "true"),
		CloseToTray: !flags.NoTray,
	})
	cancel()

	if shutdownErr := app.Shutdown(); shutdownErr != nil {
		logger.Errorf("desktop", "Graceful shutdown reported errors: %v", shutdownErr)
	}
	if runErr != nil {
		logPath := writeDesktopCrashLog(fmt.Sprintf("desktop.Run failed: %v", runErr))
		desktop.ShowErrorDialog(
			"PulseDeck 启动失败",
			fmt.Sprintf("桌面窗口初始化失败：%v\n\n诊断日志：%s", runErr, logPath),
		)
		logger.Fatalf("desktop", "Desktop host exited with error: %v", runErr)
	}
	if restartRequested {
		os.Exit(1)
	}
}

func writeDesktopCrashLog(detail string) string {
	candidates := []string{
		filepath.Join(".", "data", "desktop-crash.log"),
		filepath.Join(os.TempDir(), "pulsedeck-crash.log"),
	}
	entry := fmt.Sprintf("[%s]\n%s\n\n", time.Now().Format(time.RFC3339), detail)
	for _, p := range candidates {
		_ = os.MkdirAll(filepath.Dir(p), 0755)
		f, err := os.OpenFile(p, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0644)
		if err == nil {
			_, _ = f.WriteString(entry)
			_ = f.Close()
			if abs, absErr := filepath.Abs(p); absErr == nil {
				return abs
			}
			return p
		}
	}
	return "(unable to write log)"
}

func buildDesktopEntryURL(actualAddr string) string {
	host, port, err := net.SplitHostPort(actualAddr)
	if err != nil || port == "" {
		return "http://127.0.0.1:25774/admin/overview"
	}
	if host == "" || host == "0.0.0.0" || host == "::" || host == "[::]" {
		host = "127.0.0.1"
	}
	return fmt.Sprintf("http://%s/admin/overview", net.JoinHostPort(host, port))
}
