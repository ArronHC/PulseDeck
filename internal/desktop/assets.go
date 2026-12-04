package desktop

import (
	"context"
	_ "embed"
)

//go:embed icon.ico
var embeddedIconICO []byte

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
