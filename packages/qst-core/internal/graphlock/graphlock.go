// Package graphlock stops two programs from changing the same graph at once.
package graphlock

import (
	"errors"
	"fmt"
	"os"
	"time"
)

// ErrBusy means another save held the lock for too long.
var ErrBusy = errors.New("another program is saving to this folder, so try again in a moment")

var errHeld = errors.New("lock is held")

// Saves take milliseconds, so a long wait means the other program is stuck.
var maxWait = 10 * time.Second

const retryDelay = 5 * time.Millisecond

// Lock waits until no one else holds the graph's lock, in this process or another, and returns a function that releases
// it. The system also releases it if the process ends.
//
// Take it before reading the files a change is based on, or the save can undo someone else's. It isn't reentrant, so
// code that holds it must not call a function that takes it.
func Lock(dirPath string) (unlock func(), err error) {
	f, err := openLockFile(dirPath)
	if err != nil {
		return nil, fmt.Errorf("failed to lock folder: %w", err)
	}

	for deadline := time.Now().Add(maxWait); ; {
		err = tryLock(f)
		if err == nil {
			return func() { release(f) }, nil
		}
		if !errors.Is(err, errHeld) {
			_ = f.Close()
			return nil, fmt.Errorf("failed to lock folder: %w", err)
		}
		if time.Now().After(deadline) {
			_ = f.Close()
			return nil, ErrBusy
		}
		time.Sleep(retryDelay)
	}
}

func release(f *os.File) {
	unlockFile(f)
	_ = f.Close()
}
