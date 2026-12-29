package library

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func TestOpened(t *testing.T) {
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(root, "config", "opened-graphs.json")
	opened := NewOpened(file)
	first, second := filepath.Join(root, "first"), filepath.Join(root, "second")
	for _, dir := range []string{first, second} {
		if err := os.Mkdir(dir, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	day := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	add := func(dir string, at time.Time) {
		t.Helper()
		if err := opened.Add(dir, at); err != nil {
			t.Fatal(err)
		}
	}
	check := func(want OpenedDates) {
		t.Helper()
		// Another copy of quest sees the same dates.
		if got := NewOpened(file).Dates(); !reflect.DeepEqual(got, want) {
			t.Errorf("got %v, want %v", got, want)
		}
	}

	check(OpenedDates{})
	add(first, day)
	add(second, day)
	add(first, day.Add(time.Hour))
	check(OpenedDates{first: day.Add(time.Hour), second: day})

	// A library opened through a link holds the same graphs.
	alias := filepath.Join(root, "alias")
	if err := os.Symlink(second, alias); err != nil {
		t.Logf("without links: %v", err) // Windows may refuse to make them
	} else {
		add(alias, day.Add(time.Minute))
		check(OpenedDates{first: day.Add(time.Hour), second: day.Add(time.Minute)})
		if got := opened.Dates().Of(alias); !got.Equal(day.Add(time.Minute)) {
			t.Errorf("through a link: %v", got)
		}
	}

	// A graph that is gone is forgotten.
	if err := os.Remove(first); err != nil {
		t.Fatal(err)
	}
	add(second, day)
	check(OpenedDates{second: day})

	// Damaged dates are replaced, and no temporary files are left behind.
	for _, damaged := range []string{"[", "null", `{"x": "yesterday"}`} {
		if err := os.WriteFile(file, []byte(damaged), 0o600); err != nil {
			t.Fatal(err)
		}
		check(OpenedDates{})
		add(second, day)
		check(OpenedDates{second: day})
	}
	if entries, err := os.ReadDir(filepath.Dir(file)); err != nil || len(entries) != 1 {
		t.Errorf("config folder holds %v, %v", entries, err)
	}
}
