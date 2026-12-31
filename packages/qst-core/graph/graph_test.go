package graph

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestLoadFullSymlinkedRoot(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "sub"), 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	for name, content := range map[string]string{
		"manifest.yaml": "title: Linked\nscopes: [definition]\n",
		"a.md":          "---\nscope: definition\n---\n# A\n",
		"sub/b.md":      "---\nscope: definition\n---\n# B\n",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatalf("write %s: %v", name, err)
		}
	}
	link := filepath.Join(t.TempDir(), "link")
	if err := os.Symlink(dir, link); err != nil {
		t.Fatalf("symlink: %v", err)
	}

	ws, err := LoadFull(link)
	if err != nil {
		t.Fatalf("LoadFull failed: %v", err)
	}
	if len(ws.Guides) != 2 {
		t.Fatalf("expected 2 guides, got %d", len(ws.Guides))
	}
	b := ws.Guides["b"]
	if want := filepath.Join(link, "sub", "b.md"); b.Path != want {
		t.Errorf("expected path under the link %s, got %s", want, b.Path)
	}
	if b.FolderPath != "sub" {
		t.Errorf("expected folder path sub, got %q", b.FolderPath)
	}

	scan, err := scanGraphDir(link)
	if err != nil {
		t.Fatalf("scanGraphDir failed: %v", err)
	}
	if !slices.Equal(scan.Folders, []string{"sub"}) {
		t.Errorf("expected folders [sub], got %v", scan.Folders)
	}
}
