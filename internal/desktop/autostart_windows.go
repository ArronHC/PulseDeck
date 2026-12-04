//go:build windows

package desktop

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows/registry"
)

const (
	autostartRegPath = `Software\Microsoft\Windows\CurrentVersion\Run`
	autostartKeyName = "PulseDeck"
)

func isAutostartEnabled() bool {
	k, err := registry.OpenKey(registry.CURRENT_USER, autostartRegPath, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	val, _, err := k.GetStringValue(autostartKeyName)
	return err == nil && strings.TrimSpace(val) != ""
}

func setAutostartEnabled(enable bool) error {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, autostartRegPath, registry.SET_VALUE|registry.QUERY_VALUE)
	if err != nil {
		return err
	}
	defer k.Close()
	if !enable {
		err := k.DeleteValue(autostartKeyName)
		if err == registry.ErrNotExist {
			return nil
		}
		return err
	}
	exePath, err := os.Executable()
	if err != nil {
		return err
	}
	if resolved, err := filepath.EvalSymlinks(exePath); err == nil && resolved != "" {
		exePath = resolved
	}
	return k.SetStringValue(autostartKeyName, fmt.Sprintf(`"%s"`, exePath))
}
