//go:build !windows

package desktop

import (
	"context"
	"errors"
)

type noopGuard struct{}

func (noopGuard) Release() {}

func desktopSupported() bool {
	return false
}

func acquireSingleInstance() (SingleInstanceGuard, bool, error) {
	return noopGuard{}, false, nil
}

func runDesktop(_ context.Context, _ Options) error {
	return errors.New("native desktop window mode is only supported on Windows")
}

func showErrorDialog(_, _ string) {}
