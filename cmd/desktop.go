package cmd

import (
	"context"
	"fmt"
	"net"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"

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

	guard, alreadyRunning, err := desktop.AcquireSingleInstance()
	if err != nil {
		logger.Warnf("desktop", "Single-instance check warning: %v", err)
	} else if alreadyRunning {
		logger.Infof("desktop", "PulseDeck is already running; brought existing window to front.")
		return
	}
	if guard != nil {
		defer guard.Release()
	}

	localmode.SetEnabled(resolveLocalMode(true))
	applyWorkingDirectory(true)

	listenAddr, explicitListen := resolveListenAddr()
	app, ready := initReadyApp(listenAddr)
	if !ready || app == nil {
		return
	}

	// Only auto-fallback to an adjacent port when the user did not pin an
	// explicit listen address and we are binding loopback.
	allowFallback := !explicitListen && localmode.Enabled()
	actualAddr, serverErr, err := app.StartHTTP(allowFallback)
	if err != nil {
		logger.Fatalf("desktop", "failed to start local HTTP server: %v", err)
	}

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
		logger.Fatalf("desktop", "Desktop host exited with error: %v", runErr)
	}
	if restartRequested {
		os.Exit(1)
	}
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
