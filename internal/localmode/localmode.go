package localmode

import (
	"net"
	"net/netip"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
)

const (
	// EnvLocalMode enables local desktop/portable behavior when set to a truthy value.
	EnvLocalMode = "PULSEDECK_LOCAL"
	// DefaultLocalListenAddr restricts local deployments to loopback by default.
	DefaultLocalListenAddr = "127.0.0.1:25774"
	// DefaultServerListenAddr preserves the original server-mode default.
	DefaultServerListenAddr = "0.0.0.0:25774"
)

var enabled atomic.Bool

// Enabled reports whether PulseDeck is running in local desktop/portable mode.
func Enabled() bool {
	return enabled.Load()
}

// SetEnabled toggles local mode for the current process.
func SetEnabled(v bool) {
	enabled.Store(v)
}

// EnvEnabled parses PULSEDECK_LOCAL if set.
func EnvEnabled() (value bool, set bool) {
	raw := strings.TrimSpace(os.Getenv(EnvLocalMode))
	if raw == "" {
		return false, false
	}
	parsed, err := strconv.ParseBool(raw)
	if err != nil {
		return false, false
	}
	return parsed, true
}

// DefaultListenAddr returns the default bind address for the current mode.
func DefaultListenAddr() string {
	if Enabled() {
		return DefaultLocalListenAddr
	}
	return DefaultServerListenAddr
}

// IsLoopbackRemoteAddr verifies that the raw TCP RemoteAddr originates from a
// loopback IP address (127.0.0.0/8 or ::1). It intentionally inspects only the
// socket remote address and never trusts forwarded HTTP headers.
func IsLoopbackRemoteAddr(remoteAddr string) bool {
	raw := strings.TrimSpace(remoteAddr)
	if raw == "" {
		return false
	}
	host := raw
	if h, _, err := net.SplitHostPort(raw); err == nil {
		host = h
	}
	host = strings.TrimPrefix(strings.TrimSuffix(host, "]"), "[")
	if zoneIdx := strings.IndexByte(host, '%'); zoneIdx >= 0 {
		host = host[:zoneIdx]
	}
	addr, err := netip.ParseAddr(host)
	if err != nil {
		return false
	}
	return addr.Unmap().IsLoopback()
}

// EnsurePortableWorkingDir switches the working directory to the executable's
// directory so relative paths such as ./data and ./cache stay next to the
// binary even when launched from a desktop shortcut or Windows autostart.
// Temporary `go run` binaries are left untouched to avoid breaking local dev.
func EnsurePortableWorkingDir() (string, error) {
	exePath, err := os.Executable()
	if err != nil {
		return "", err
	}
	resolved, err := filepath.EvalSymlinks(exePath)
	if err == nil && resolved != "" {
		exePath = resolved
	}
	dir := filepath.Dir(exePath)
	if isGoRunTempDir(dir) {
		return os.Getwd()
	}
	if err := os.Chdir(dir); err != nil {
		return "", err
	}
	return dir, nil
}

func isGoRunTempDir(dir string) bool {
	normalized := strings.ToLower(filepath.ToSlash(dir))
	tempDir := strings.ToLower(filepath.ToSlash(os.TempDir()))
	if tempDir != "" && strings.HasPrefix(normalized, strings.TrimSuffix(tempDir, "/")+"/") && strings.Contains(normalized, "go-build") {
		return true
	}
	return strings.Contains(normalized, "/go-build")
}
