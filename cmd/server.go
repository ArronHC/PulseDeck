package cmd

import (
	"context"
	"errors"
	"os"
	"strings"

	"github.com/komari-monitor/komari/cmd/flags"
	"github.com/komari-monitor/komari/internal/localmode"
	appserver "github.com/komari-monitor/komari/internal/server"
	logger "github.com/komari-monitor/komari/utils/log"
	frontendpublic "github.com/komari-monitor/komari/web/public"
	"github.com/spf13/cobra"
)

var ServerCmd = &cobra.Command{
	Use:   "server",
	Short: "Start the server (headless HTTP mode)",
	Long:  `Start the PulseDeck HTTP server without launching a desktop GUI window.`,
	Run: func(cmd *cobra.Command, args []string) {
		RunServer()
	},
}

func init() {
	RootCmd.AddCommand(ServerCmd)
}

func resolveLocalMode(defaultForDesktop bool) bool {
	if flags.LocalMode {
		return true
	}
	if envVal, set := localmode.EnvEnabled(); set {
		return envVal
	}
	return defaultForDesktop
}

func resolveListenAddr() (addr string, explicit bool) {
	if v := strings.TrimSpace(flags.Listen); v != "" {
		return v, true
	}
	if v := strings.TrimSpace(os.Getenv("KOMARI_LISTEN")); v != "" {
		return v, true
	}
	return localmode.DefaultListenAddr(), false
}

func applyWorkingDirectory(portableDefault bool) {
	if wd := strings.TrimSpace(flags.WorkDir); wd != "" {
		if err := os.MkdirAll(wd, 0755); err != nil {
			logger.Fatalf("server", "create work-dir %q failed: %v", wd, err)
		}
		if err := os.Chdir(wd); err != nil {
			logger.Fatalf("server", "chdir to work-dir %q failed: %v", wd, err)
		}
		return
	}
	if portableDefault {
		if _, err := localmode.EnsurePortableWorkingDir(); err != nil {
			logger.Warnf("server", "unable to switch working directory next to executable: %v", err)
		}
	}
}

// initReadyApp runs every startup lifecycle phase through BuildRouter.
// It returns (nil, false) when a guide server exited cleanly without completion.
func initReadyApp(listenAddr string) (*appserver.App, bool) {
	if err := frontendpublic.PrepareDefaultDist(); err != nil {
		logger.Fatalf("server", "prepare default frontend failed: %v", err)
	}

	app := appserver.New(appserver.Options{ListenAddr: listenAddr})
	if err := app.Bootstrap(); err != nil {
		_ = app.Shutdown()
		logger.Fatalf("server", "server startup failed at %q: %v", "bootstrap", err)
	}

	installRequired, err := app.InstallRequired()
	if err != nil {
		_ = app.Shutdown()
		logger.Fatalf("server", "server startup failed at %q: %v", "detect-first-run-install", err)
	}
	if installRequired {
		headlessDone, err := app.TryHeadlessInstall(context.Background())
		if err != nil {
			_ = app.Shutdown()
			logger.Fatalf("server", "server startup failed at %q: %v", "headless-first-run-install", err)
		}
		if !headlessDone && localmode.Enabled() {
			localDone, err := app.TryLocalAutoInstall(context.Background())
			if err != nil {
				_ = app.Shutdown()
				logger.Fatalf("server", "server startup failed at %q: %v", "local-auto-install", err)
			}
			headlessDone = localDone
		}
		if !headlessDone {
			completed, err := app.RunInstallGuide()
			if err != nil {
				_ = app.Shutdown()
				logger.Fatalf("server", "server startup failed at %q: %v", "run-first-run-install", err)
			}
			if !completed {
				return nil, false
			}
		}
	}

	for {
		requirement, err := app.DatabaseMigrationRequired()
		if err != nil {
			completed, recoveryErr := app.RunMetricStoreRecovery(err)
			if recoveryErr != nil {
				_ = app.Shutdown()
				logger.Fatalf("server", "server startup failed at %q: %v", "database-migration-detection-recovery", recoveryErr)
			}
			if !completed {
				return nil, false
			}
			continue
		}
		if !requirement.Required() {
			break
		}
		completed, err := app.RunDatabaseMigration(requirement)
		if err != nil {
			_ = app.Shutdown()
			logger.Fatalf("server", "server startup failed at %q: %v", "run-database-migration", err)
		}
		if !completed {
			return nil, false
		}
	}

	// Metric store 是唯一允许进入恢复向导的启动阶段：主库已经在
	// Bootstrap 中就绪，因此可以保留登录能力并让管理员修正 DSN。
	if err := app.ConnectMetricStoreWithRetry(); err != nil {
		completed, recoveryErr := app.RunMetricStoreRecovery(err)
		if recoveryErr != nil {
			_ = app.Shutdown()
			logger.Fatalf("server", "server startup failed at %q: %v", "metric-store-recovery", recoveryErr)
		}
		if !completed {
			return nil, false
		}
	}

	// 其余初始化阶段：任一步失败都不应继续对外服务。
	type stage struct {
		name string
		fn   func() error
	}
	stages := []stage{
		{"init-stores", app.InitStores},
		{"init-providers", app.InitProviders},
		{"start-background", app.StartBackground},
		{"build-router", app.BuildRouter},
	}
	for _, s := range stages {
		if err := s.fn(); err != nil {
			// 已登记的资源尽力回收，再退出。
			_ = app.Shutdown()
			logger.Fatalf("server", "server startup failed at %q: %v", s.name, err)
		}
	}
	return app, true
}

// RunServer 按显式的生命周期阶段启动无界面服务端。
func RunServer() {
	isLocal := resolveLocalMode(false)
	localmode.SetEnabled(isLocal)
	applyWorkingDirectory(isLocal)

	listenAddr, _ := resolveListenAddr()
	app, ready := initReadyApp(listenAddr)
	if !ready || app == nil {
		return
	}

	if err := app.Run(); err != nil {
		if errors.Is(err, appserver.ErrRestartRequested) {
			logger.Infof("server", "Service stopped for restart: %v", err)
			os.Exit(1)
		}
		logger.Fatalf("server", "server exited with error: %v", err)
	}
}
