package library

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestRecent(t *testing.T) {
	root := t.TempDir()
	file := filepath.Join(root, "config", "recent-folders.json")
	recent := NewRecent(file)
	add := func(name string) string {
		t.Helper()
		folder := filepath.Join(root, name)
		if err := os.MkdirAll(folder, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := recent.Add(folder); err != nil {
			t.Fatal(err)
		}
		return folder
	}
	check := func(want ...string) {
		t.Helper()
		// Another copy of quest sees the same list.
		if got := NewRecent(file).List(); !slices.Equal(got, want) {
			t.Errorf("got %q, want %q", got, want)
		}
	}

	check()
	first, second := add("first"), add("second")
	check(second, first)
	add("first")
	check(first, second)

	// Another way to write a folder's path isn't another folder. Windows and macOS usually ignore case, too.
	alias := filepath.Join(root, "FIRST")
	if _, err := os.Stat(alias); err != nil {
		if err := os.Symlink(first, alias); err != nil {
			t.Skipf("can't make a link: %v", err)
		}
	}
	if err := recent.Add(alias); err != nil {
		t.Fatal(err)
	}
	check(alias, second)
	// Earlier versions saved such paths side by side.
	data, err := json.Marshal([]string{first, alias, second})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, data, 0o600); err != nil {
		t.Fatal(err)
	}
	check(first, second)

	if err := os.RemoveAll(alias); err != nil {
		t.Fatal(err)
	}
	if err := os.RemoveAll(first); err != nil {
		t.Fatal(err)
	}
	check(second)

	var want []string
	for i := range maxRecent + 2 {
		want = append([]string{add(fmt.Sprint(i))}, want...)
	}
	check(want[:maxRecent]...)

	// A damaged list is replaced, and no temporary files are left behind.
	if err := os.WriteFile(file, []byte("["), 0o600); err != nil {
		t.Fatal(err)
	}
	check()
	check(add("second"))
	if entries, err := os.ReadDir(filepath.Dir(file)); err != nil || len(entries) != 1 {
		t.Errorf("config folder holds %v, %v", entries, err)
	}
}
