package desktop

import (
	"context"
	_ "embed"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

//go:embed icon.ico
var embeddedIconICO []byte

var traceMu sync.Mutex

// Options configures the native desktop window and system tray host.
type Options struct {
	Title       string
	URL         string
	DataDir     string
	CacheDir    string
	Width       uint
	Height      uint
	Debug       bool
	CloseToTray bool
	OnQuit      func()
}

// SingleInstanceGuard holds a process-wide single-instance lock on desktop OSes.
type SingleInstanceGuard interface {
	Release()
}

// Run launches the native desktop experience (window + tray) and blocks until
// the user requests exit or ctx is cancelled.
func Run(ctx context.Context, opts Options) error {
	return runDesktop(ctx, opts)
}

// AcquireSingleInstance tries to claim the desktop single-instance lock.
// If another instance is already running, it signals that instance to show
// its window and returns (nil, true, nil).
func AcquireSingleInstance() (SingleInstanceGuard, bool, error) {
	return acquireSingleInstance()
}

// Supported reports whether native desktop window/tray mode is available on
// the current operating system.
func Supported() bool {
	return desktopSupported()
}

// ShowErrorDialog displays a native desktop error dialog on fatal startup
// failures so GUI builds never fail silently without explaining why.
func ShowErrorDialog(title, message string) {
	showErrorDialog(title, message)
}

// StartupTracePath returns the per-user temporary startup trace log path.
func StartupTracePath() string {
	return filepath.Join(os.TempDir(), "pulsedeck-startup.log")
}

// ResetStartupTrace truncates the startup trace log for a fresh launch.
func ResetStartupTrace() {
	traceMu.Lock()
	defer traceMu.Unlock()
	p := StartupTracePath()
	_ = os.WriteFile(p, []byte(fmt.Sprintf("[%s] pid=%d launch\n", time.Now().Format(time.RFC3339), os.Getpid())), 0644)
}

// TraceStartup appends a timestamped milestone line to the startup trace log.
func TraceStartup(stage string) {
	traceMu.Lock()
	defer traceMu.Unlock()
	p := StartupTracePath()
	f, err := os.OpenFile(p, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0644)
	if err != nil {
		return
	}
	_, _ = fmt.Fprintf(f, "[%s] pid=%d %s\n", time.Now().Format(time.RFC3339), os.Getpid(), stage)
	_ = f.Close()
}
