package graphlock

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows"
)

// openLockFile opens a file in the user's cache folder that stands for the graph, because Windows can't lock folders.
func openLockFile(dirPath string) (*os.File, error) {
	path, err := lockPath(dirPath)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	return os.OpenFile(path, os.O_RDWR|os.O_CREATE, 0o644)
}

func lockPath(dirPath string) (string, error) {
	path, err := filepath.Abs(dirPath)
	if err != nil {
		return "", err
	}
	// This also fails if the graph doesn't exist.
	if path, err = filepath.EvalSymlinks(path); err != nil {
		return "", err
	}
	cacheDir, err := os.UserCacheDir()
	if err != nil {
		return "", err
	}
	name := sha256.Sum256([]byte(strings.ToLower(path)))
	return filepath.Join(cacheDir, "quest", "locks", hex.EncodeToString(name[:16])+".lock"), nil
}

// Forget removes what Lock left behind for a temporary folder. Call it before deleting the folder.
func Forget(dirPath string) {
	if path, err := lockPath(dirPath); err == nil {
		_ = os.Remove(path)
	}
}

func tryLock(f *os.File) error {
	err := windows.LockFileEx(windows.Handle(f.Fd()), windows.LOCKFILE_EXCLUSIVE_LOCK|windows.LOCKFILE_FAIL_IMMEDIATELY, 0, 1, 0, new(windows.Overlapped))
	if errors.Is(err, windows.ERROR_LOCK_VIOLATION) {
		return errHeld
	}
	return err
}

func unlockFile(f *os.File) {
	_ = windows.UnlockFileEx(windows.Handle(f.Fd()), 0, 1, 0, new(windows.Overlapped))
}
