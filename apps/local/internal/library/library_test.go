package library

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestGraphNames(t *testing.T) {
	parent := t.TempDir()
	root := filepath.Join(parent, "library")
	for _, dir := range []string{
		"library/calculus/unit", // a folder inside a graph isn't searched
		"library/Maps/PostGIS",
		"library/Maps/QGIS",
		"library/Maps/.hidden",
		"library/Maps/deeper/graph",
		"library/node_modules/package",
		"library/.trash/old",
		"outside/graph",
	} {
		if err := os.MkdirAll(filepath.Join(parent, dir), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(parent, dir, "manifest.yaml"), nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(root, "calculus", "manifest.yaml"), nil, 0o644); err != nil {
		t.Fatal(err)
	}
	for link, target := range map[string]string{"linked": "outside", "Maps/linked": "outside/graph"} {
		if err := os.Symlink(filepath.Join(parent, target), filepath.Join(root, link)); err != nil {
			t.Logf("without links: %v", err) // Windows may refuse to make them
		}
	}
	locked := filepath.Join(root, "locked")
	if err := os.Mkdir(locked, 0); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(locked, 0o755) })

	lib, err := Open(root)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"Maps/PostGIS", "Maps/QGIS", "calculus"}
	if got, err := lib.GraphNames(); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %q, %v, want %q", got, err, want)
	}
	if got, err := lib.GraphDir("Maps/PostGIS"); err != nil || got != filepath.Join(root, "Maps", "PostGIS") {
		t.Errorf("got %q, %v", got, err)
	}
	for _, name := range []string{"Maps", "PostGIS", "Maps/deeper/graph", "Maps/../calculus", "Maps/linked", "../outside/graph", "calculus/unit"} {
		if got, err := lib.GraphDir(name); err == nil {
			t.Errorf("%s opened %s", name, got)
		}
	}
}
