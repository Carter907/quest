package atomicfile

import (
	"bytes"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func mustWrite(t *testing.T, path string, data string, mode os.FileMode) {
	t.Helper()
	if err := os.WriteFile(path, []byte(data), mode); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(path, mode); err != nil {
		t.Fatal(err)
	}
}

func assertContent(t *testing.T, path string, want string) {
	t.Helper()
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != want {
		t.Fatalf("%s = %q, want %q", filepath.Base(path), got, want)
	}
}

func assertOnlyFiles(t *testing.T, dir string, want int) {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != want {
		t.Fatalf("got %d files in the folder, want %d: %v", len(entries), want, entries)
	}
}

func TestWriteCreatesAndReplaces(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "items.yaml")
	for _, want := range []string{"first version, which is longer", "second"} {
		if err := Write(path, []byte(want)); err != nil {
			t.Fatal(err)
		}
		assertContent(t, path, want)
	}
	assertOnlyFiles(t, dir, 1)
}

func TestWriteDoesNotCreateFolders(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "moved-away")
	if err := Write(filepath.Join(dir, "items.yaml"), []byte("x")); !os.IsNotExist(err) {
		t.Fatalf("got error %v, want not exist", err)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatal("the missing folder was created")
	}
}

func TestWriteFailureKeepsOldFile(t *testing.T) {
	if runtime.GOOS == "windows" || os.Geteuid() == 0 {
		t.Skip("needs folder permissions that apply to the current user")
	}
	dir := t.TempDir()
	path := filepath.Join(dir, "items.yaml")
	mustWrite(t, path, "old", 0o644)
	if err := os.Chmod(dir, 0o555); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(dir, 0o755) })

	if err := Write(path, []byte("new")); err == nil {
		t.Fatal("expected an error")
	}
	assertContent(t, path, "old")
	assertOnlyFiles(t, dir, 1)
}

func TestWriteKeepsPermissions(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows has no Unix permissions")
	}
	path := filepath.Join(t.TempDir(), ".practice_history.json")
	mustWrite(t, path, "old", 0o600)
	if err := Write(path, []byte("new")); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("mode = %v, want 0600", info.Mode().Perm())
	}
}

func TestWriteRefusesReadOnlyFile(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root can write to read-only files")
	}
	dir := t.TempDir()
	path := filepath.Join(dir, "items.yaml")
	mustWrite(t, path, "old", 0o444)
	t.Cleanup(func() { _ = os.Chmod(path, 0o644) })

	if err := Write(path, []byte("new")); !os.IsPermission(err) {
		t.Fatalf("got error %v, want a permission error", err)
	}
	assertContent(t, path, "old")
	assertOnlyFiles(t, dir, 1)
}

func TestWriteKeepsSymlink(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(t.TempDir(), "shared.yaml")
	link := filepath.Join(dir, "items.yaml")
	mustWrite(t, target, "old", 0o644)
	if err := os.Symlink(target, link); err != nil {
		t.Skipf("symlinks aren't available: %v", err)
	}
	if err := Write(link, []byte("new")); err != nil {
		t.Fatal(err)
	}
	assertContent(t, target, "new")
	info, err := os.Lstat(link)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode()&os.ModeSymlink == 0 {
		t.Fatal("the symlink was replaced by a file")
	}
}

func TestReadersNeverSeeAPartialFile(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows can refuse to replace a file while it is being read")
	}
	path := filepath.Join(t.TempDir(), "items.yaml")
	versions := [][]byte{bytes.Repeat([]byte("a"), 1<<20), bytes.Repeat([]byte("b"), 1<<19)}
	mustWrite(t, path, string(versions[0]), 0o644)

	done := make(chan error, 1)
	go func() {
		for i := range 100 {
			if err := Write(path, versions[i%2]); err != nil {
				done <- err
				return
			}
		}
		done <- nil
	}()
	for {
		got, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(got, versions[0]) && !bytes.Equal(got, versions[1]) {
			t.Fatalf("read a partial file of %d bytes", len(got))
		}
		select {
		case err := <-done:
			if err != nil {
				t.Fatal(err)
			}
			return
		default:
		}
	}
}
