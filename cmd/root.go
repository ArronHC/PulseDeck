package cmd

import (
	"fmt"
	"os"

	"github.com/komari-monitor/komari/cmd/flags"
	"github.com/komari-monitor/komari/internal/desktop"
	"github.com/spf13/cobra"
)

func GetEnv(key, defaultValue string) string {
	value := os.Getenv(key)
	if value == "" {
		return defaultValue
	}
	return value
}

var RootCmd = &cobra.Command{
	Use:   "pulsedeck",
	Short: "PulseDeck — local & self-hosted observability, uptime, and proxy deck",
	Long:  `PulseDeck — local desktop & self-hosted server probe, uptime monitoring, and proxy subscription deck.`,
	Run: func(cmd *cobra.Command, args []string) {
		if desktop.Supported() && !flags.Headless {
			RunDesktop()
			return
		}
		RunServer()
	},
}

func Execute() {
	if err := RootCmd.Execute(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func init() {
	RootCmd.PersistentFlags().StringVarP(&flags.DatabaseType, "db-type", "t", "sqlite", "Database type (sqlite)")
	RootCmd.PersistentFlags().StringVarP(&flags.DatabaseFile, "database", "d", "./data/komari.db", "SQLite database file path")
	RootCmd.PersistentFlags().StringVarP(&flags.Listen, "listen", "l", "", "监听地址 [env: KOMARI_LISTEN]（本地模式默认 127.0.0.1:25774，服务端默认 0.0.0.0:25774）")
	RootCmd.PersistentFlags().BoolVar(&flags.LocalMode, "local", false, "启用本地模式（默认仅绑定 127.0.0.1，跳过安装向导并启用本机免登录）[env: PULSEDECK_LOCAL]")
	RootCmd.PersistentFlags().BoolVar(&flags.Headless, "headless", false, "无界面模式运行（Windows 下不打开桌面窗口与托盘）")
	RootCmd.PersistentFlags().BoolVar(&flags.NoTray, "no-tray", false, "桌面模式下关闭主窗口直接退出，不最小化到系统托盘")
	RootCmd.PersistentFlags().StringVar(&flags.WorkDir, "work-dir", "", "指定工作目录（用于存放 ./data 与 ./cache）")
}
