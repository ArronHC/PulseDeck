package flags

import "strings"

const (
	DatabaseTypeSQLite = "sqlite"
)

var (
	// 数据库配置
	DatabaseType string // 数据库类型：sqlite
	DatabaseFile string // SQLite数据库文件路径

	Listen    string
	LocalMode bool   // 启用本地便携模式（默认仅监听 127.0.0.1，本机回环免登录，跳过安装向导）
	Headless  bool   // 禁用桌面窗口，仅以无界面服务端模式运行
	NoTray    bool   // 桌面模式下关闭窗口即退出，不最小化到托盘
	WorkDir   string // 可选：显式指定工作目录（存放 ./data 与 ./cache）
)

func NormalizeDatabaseType(databaseType string) string {
	databaseType = strings.ToLower(strings.TrimSpace(databaseType))
	if databaseType == "" {
		return DatabaseTypeSQLite
	}
	return databaseType
}

func ApplyDatabaseTypeNormalization() string {
	DatabaseType = NormalizeDatabaseType(DatabaseType)
	return DatabaseType
}

func IsSQLite() bool {
	return NormalizeDatabaseType(DatabaseType) == DatabaseTypeSQLite
}

func SupportedDatabaseTypes() string {
	return DatabaseTypeSQLite
}
