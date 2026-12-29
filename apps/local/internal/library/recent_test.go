package library

import (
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
	if err := os.Remove(first); err != nil {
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
