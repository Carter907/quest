package graphlock

import (
	"bufio"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

const holdEnv = "GRAPHLOCK_TEST_HOLD"

// TestMain lets a test run this binary again as a second process that holds a lock until it is killed.
func TestMain(m *testing.M) {
	if dir := os.Getenv(holdEnv); dir != "" {
		if _, err := Lock(dir); err != nil {
			fmt.Println(err)
			os.Exit(1)
		}
		fmt.Println("locked")
		time.Sleep(time.Minute)
		os.Exit(1)
	}
	os.Exit(m.Run())
}

func setMaxWait(t *testing.T, wait time.Duration) {
	t.Helper()
	old := maxWait
	maxWait = wait
	t.Cleanup(func() { maxWait = old })
}

func mustLock(t *testing.T, dir string) func() {
	t.Helper()
	unlock, err := Lock(dir)
	if err != nil {
		t.Fatal(err)
	}
	return unlock
}

func TestLockWaitsForRelease(t *testing.T) {
	dir := t.TempDir()
	unlock := mustLock(t, dir)
	released := make(chan struct{})
	go func() {
		time.Sleep(50 * time.Millisecond)
		close(released)
		unlock()
	}()

	second := mustLock(t, dir)
	defer second()
	select {
	case <-released:
	default:
		t.Fatal("got the lock while it was still held")
	}
}

func TestLockGivesUp(t *testing.T) {
	setMaxWait(t, 30*time.Millisecond)
	dir := t.TempDir()
	unlock := mustLock(t, dir)
	if _, err := Lock(dir); !errors.Is(err, ErrBusy) {
		t.Fatalf("got error %v, want ErrBusy", err)
	}
	unlock()
	mustLock(t, dir)()
}

func TestGraphsHaveSeparateLocks(t *testing.T) {
	setMaxWait(t, 0)
	defer mustLock(t, t.TempDir())()
	defer mustLock(t, t.TempDir())()
}

func TestSymlinkSharesTheLock(t *testing.T) {
	setMaxWait(t, 0)
	dir := t.TempDir()
	link := filepath.Join(t.TempDir(), "link")
	if err := os.Symlink(dir, link); err != nil {
		t.Skipf("symlinks aren't available: %v", err)
	}
	defer mustLock(t, dir)()
	if _, err := Lock(link); !errors.Is(err, ErrBusy) {
		t.Fatalf("got error %v, want ErrBusy", err)
	}
}

func TestLockNeedsAnExistingGraph(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "moved-away")
	if _, err := Lock(dir); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("got error %v, want not exist", err)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatal("the missing folder was created")
	}
}

func TestLockAddsNothingToTheGraph(t *testing.T) {
	dir := t.TempDir()
	defer mustLock(t, dir)()
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 0 {
		t.Fatalf("entries = %v, err = %v", entries, err)
	}
}

func TestKilledProcessReleasesTheLock(t *testing.T) {
	dir := t.TempDir()
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(self)
	cmd.Env = append(os.Environ(), holdEnv+"="+dir)
	out, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cmd.Process.Kill() })
	if line, _ := bufio.NewReader(out).ReadString('\n'); line != "locked\n" {
		t.Fatalf("the other process said %q", line)
	}

	setMaxWait(t, 30*time.Millisecond)
	if _, err := Lock(dir); !errors.Is(err, ErrBusy) {
		t.Fatalf("got error %v while another process held the lock, want ErrBusy", err)
	}

	if err := cmd.Process.Kill(); err != nil {
		t.Fatal(err)
	}
	_ = cmd.Wait()
	setMaxWait(t, 5*time.Second)
	mustLock(t, dir)()
}
