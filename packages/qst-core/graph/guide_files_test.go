package graph

import (
	"encoding/json"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// testdata/guide_files.json is copied from internal/graph/testdata in the qst repository, whose docs/format.md
// defines which files are guides. Change both copies together.
func TestGuideFiles(t *testing.T) {
	data, err := os.ReadFile("testdata/guide_files.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases struct {
		Guides    []string `json:"guides"`
		NotGuides []string `json:"not_guides"`
	}
	if err := json.Unmarshal(data, &cases); err != nil {
		t.Fatal(err)
	}

	dir := t.TempDir()
	for _, name := range slices.Concat(cases.Guides, cases.NotGuides) {
		path := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte("---\nscope: definition\n---\nText.\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	var want []string
	for _, name := range cases.Guides {
		want = append(want, strings.TrimSuffix(filepath.Base(name), ".md"))
	}
	slices.Sort(want)

	scan, err := scanGraphDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	if got := slices.Sorted(maps.Keys(scan.Guides)); !slices.Equal(got, want) {
		t.Errorf("guides = %v, want %v", got, want)
	}
	// The editor offers these folders for guides.
	wantFolders := []string{"Public", "algebra", "algebra/curriculums", "algebra/quizzes", "sub"}
	if !slices.Equal(scan.Folders, wantFolders) {
		t.Errorf("folders = %v, want %v", scan.Folders, wantFolders)
	}
}
