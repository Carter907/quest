package graph

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestManifestNames(t *testing.T) {
	tests := []struct {
		name  string
		files []string
		want  string // the manifest that is read, or "" if none can be
	}{
		{name: "manifest.yaml", files: []string{"manifest.yaml"}, want: "manifest.yaml"},
		{name: "quest.yaml", files: []string{"quest.yaml"}, want: "quest.yaml"},
		{name: "manifest.yaml first", files: []string{"manifest.yaml", "qst.yaml", "quest.yaml"}, want: "manifest.yaml"},
		{name: "qst.yaml ignored", files: []string{"qst.yaml", "quest.yaml"}, want: "quest.yaml"},
		{name: "only qst.yaml", files: []string{"qst.yaml"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			for _, file := range tt.files {
				content := "title: " + file + "\nscopes: [definition]\n"
				if err := os.WriteFile(filepath.Join(dir, file), []byte(content), 0o644); err != nil {
					t.Fatal(err)
				}
			}

			// A folder with only qst.yaml still counts as a graph, so that opening it says what to rename.
			if !IsGraph(dir) {
				t.Error("IsGraph = false")
			}
			loaded, err := Load(dir)
			if tt.want == "" {
				if err == nil || !strings.Contains(err.Error(), "rename it to manifest.yaml") {
					t.Fatalf("Load error = %v, want one that says to rename qst.yaml", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if loaded.ManifestFile != tt.want || loaded.Title != tt.want {
				t.Errorf("read %q with title %q, want %q", loaded.ManifestFile, loaded.Title, tt.want)
			}
		})
	}
}
