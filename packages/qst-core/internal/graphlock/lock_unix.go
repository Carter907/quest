//go:build !windows

package graphlock

import (
	"errors"
	"os"
	"syscall"
)

// openLockFile opens the graph folder itself. Locking it leaves no extra file in the graph, and works whichever path or
// symlink was used to open it.
func openLockFile(dirPath string) (*os.File, error) {
	return os.Open(dirPath)
}

// Forget removes what Lock left behind for a temporary folder. Call it before deleting the folder.
func Forget(string) {}

func tryLock(f *os.File) error {
	for {
		err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
		switch {
		case err == syscall.EINTR:
			continue
		case err == syscall.EWOULDBLOCK:
			return errHeld
		case errors.Is(err, errors.ErrUnsupported), err == syscall.ENOLCK, err == syscall.EBADF:
			// Some network drives can't lock folders. Saving without a lock is better than not saving.
			return nil
		}
		return err
	}
}

func unlockFile(f *os.File) {
	_ = syscall.Flock(int(f.Fd()), syscall.LOCK_UN)
}
