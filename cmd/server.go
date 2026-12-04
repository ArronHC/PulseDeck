package cmd

import (
	"context"
	"errors"
	"fmt"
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

func applyWorkingDirectory(portableDefault bool) error {
	if wd := strings.TrimSpace(flags.WorkDir); wd != "" {
		if err := os.MkdirAll(wd, 0755); err != nil {
			return fmt.Errorf("create work-dir %q failed: %w", wd, err)
		}
		if err := os.Chdir(wd); err != nil {
			return fmt.Errorf("chdir to work-dir %q failed: %w", wd, err)
		}
		return nil
	}
	if portableDefault {
		if _, err := localmode.EnsurePortableWorkingDir(); err != nil {
			logger.Warnf("server", "unable to switch working directory next to executable: %v", err)
		}
	}
	return nil
}

// initReadyApp runs every startup lifecycle phase through BuildRouter.
// It returns (nil, false, nil) when an interactive guide server exited cleanly without completion.
// When allowInteractiveGuides is false (desktop GUI mode), failures return an error immediately
// instead of blocking headlessly or exiting silently via logger.Fatalf.
func initReadyApp(listenAddr string, allowInteractiveGuides bool) (*appserver.App, bool, error) {
	if err := frontendpublic.PrepareDefaultDist(); err != nil {
		return nil, false, fmt.Errorf("prepare default frontend failed: %w", err)
	}

	app := appserver.New(appserver.Options{ListenAddr: listenAddr})
	if err := app.Bootstrap(); err != nil {
		_ = app.Shutdown()
		return nil, false, fmt.Errorf("server startup failed at %q: %w", "bootstrap", err)
	}

	installRequired, err := app.InstallRequired()
	if err != nil {
		_ = app.Shutdown()
		return nil, false, fmt.Errorf("server startup failed at %q: %w", "detect-first-run-install", err)
	}
	if installRequired {
		headlessDone, err := app.TryHeadlessInstall(context.Background())
		if err != nil {
			_ = app.Shutdown()
			return nil, false, fmt.Errorf("server startup failed at %q: %w", "headless-first-run-install", err)
		}
		if !headlessDone && localmode.Enabled() {
			localDone, err := app.TryLocalAutoInstall(context.Background())
			if err != nil {
				_ = app.Shutdown()
				return nil, false, fmt.Errorf("server startup failed at %q: %w", "local-auto-install", err)
			}
			headlessDone = localDone
		}
		if !headlessDone {
			if !allowInteractiveGuides {
				_ = app.Shutdown()
				return nil, false, fmt.Errorf("first-run local initialization did not complete")
			}
			completed, err := app.RunInstallGuide()
			if err != nil {
				_ = app.Shutdown()
				return nil, false, fmt.Errorf("server startup failed at %q: %w", "run-first-run-install", err)
			}
			if !completed {
				return nil, false, nil
			}
		}
	}

	for {
		requirement, err := app.DatabaseMigrationRequired()
		if err != nil {
			if !allowInteractiveGuides {
				_ = app.Shutdown()
				return nil, false, fmt.Errorf("database migration check failed: %w", err)
			}
			completed, recoveryErr := app.RunMetricStoreRecovery(err)
			if recoveryErr != nil {
				_ = app.Shutdown()
				return nil, false, fmt.Errorf("server startup failed at %q: %w", "database-migration-detection-recovery", recoveryErr)
			}
			if !completed {
				return nil, false, nil
			}
			continue
		}
		if !requirement.Required() {
			break
		}
		if !allowInteractiveGuides {
			_ = app.Shutdown()
			return nil, false, fmt.Errorf("database migration required before desktop launch")
		}
		completed, err := app.RunDatabaseMigration(requirement)
		if err != nil {
			_ = app.Shutdown()
			return nil, false, fmt.Errorf("server startup failed at %q: %w", "run-database-migration", err)
		}
		if !completed {
			return nil, false, nil
		}
	}

	// Metric store 是唯一允许进入恢复向导的启动阶段：主库已经在
	// Bootstrap 中就绪，因此可以保留登录能力并让管理员修正 DSN。
	if err := app.ConnectMetricStoreWithRetry(); err != nil {
		if !allowInteractiveGuides {
			_ = app.Shutdown()
			return nil, false, fmt.Errorf("metric store connection failed: %w", err)
		}
		completed, recoveryErr := app.RunMetricStoreRecovery(err)
		if recoveryErr != nil {
			_ = app.Shutdown()
			return nil, false, fmt.Errorf("server startup failed at %q: %w", "metric-store-recovery", recoveryErr)
		}
		if !completed {
			return nil, false, nil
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
			return nil, false, fmt.Errorf("server startup failed at %q: %w", s.name, err)
		}
	}
	return app, true, nil
}

// RunServer 按显式的生命周期阶段启动无界面服务端。
func RunServer() {
	isLocal := resolveLocalMode(false)
	localmode.SetEnabled(isLocal)
	if err := applyWorkingDirectory(isLocal); err != nil {
		logger.Fatalf("server", "%v", err)
	}

	listenAddr, _ := resolveListenAddr()
	app, ready, err := initReadyApp(listenAddr, true)
	if err != nil {
		logger.Fatalf("server", "%v", err)
	}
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
