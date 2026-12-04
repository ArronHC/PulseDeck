//go:build !windows

package statushub

import (
	"errors"
	"os/exec"
	"syscall"
)

func configureProxyCmd(_ *exec.Cmd) {}

func isConnRefused(err error) bool {
	return errors.Is(err, syscall.ECONNREFUSED)
}
