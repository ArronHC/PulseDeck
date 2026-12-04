//go:build windows

package statushub

import (
	"errors"
	"os/exec"
	"syscall"
)

const wsaeConnRefused syscall.Errno = 10061

// configureProxyCmd hides the transient console window when PulseDeck launches
// mihomo.exe or sing-box.exe on Windows desktop deployments.
func configureProxyCmd(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
}

func isConnRefused(err error) bool {
	return errors.Is(err, syscall.ECONNREFUSED) || errors.Is(err, wsaeConnRefused)
}
