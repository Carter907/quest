package workspace

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"gopkg.in/yaml.v3"
)

// testdata/rename is copied from internal/graph/testdata/rename in the qst repository, whose rename passes the same
// test. It names one guide in every place that qst's docs/format.md defines. Change both copies together.
func TestRenameSampleGraph(t *testing.T) {
	dir, want := t.TempDir(), filepath.Join("testdata", "rename", "after")
	if err := os.CopyFS(dir, os.DirFS(filepath.Join("testdata", "rename", "before"))); err != nil {
		t.Fatal(err)
	}
	if res, err := RenameGuide(dir, "Boiling", "Boiling Point"); err != nil || !res.Saved {
		t.Fatalf("RenameGuide failed: %+v %v", res, err)
	}

	// Saving can change how a file is written, so compare what the files say.
	for _, name := range []string{"manifest.yaml", "quizzes/water.yaml", "curriculums/water.yaml"} {
		if got, want := readYAML(t, filepath.Join(dir, name)), readYAML(t, filepath.Join(want, name)); !reflect.DeepEqual(got, want) {
			t.Errorf("%s = %v, want %v", name, got, want)
		}
	}
	if got, want := loadItems(t, dir), loadItems(t, want); !reflect.DeepEqual(got, want) {
		t.Errorf("items.yaml = %+v, want %+v", got, want)
	}
	if got, want := loadGuides(t, dir), loadGuides(t, want); !reflect.DeepEqual(got, want) {
		t.Errorf("guides = %+v, want %+v", got, want)
	}
}

func readYAML(t *testing.T, path string) any {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var content any
	if err := yaml.Unmarshal(data, &content); err != nil {
		t.Fatal(err)
	}
	return content
}

func loadItems(t *testing.T, dir string) []quiz.QuizItemDTO {
	t.Helper()
	items, err := quiz.GetItems(dir, "")
	if err != nil {
		t.Fatal(err)
	}
	return items
}

// loadGuides returns the guides without the details that depend on where and how they were saved.
func loadGuides(t *testing.T, dir string) map[string]graph.GuideDetailDTO {
	t.Helper()
	snap, err := graph.LoadSnapshot(dir)
	if err != nil {
		t.Fatal(err)
	}
	guides := make(map[string]graph.GuideDetailDTO)
	for id, g := range snap.Guides {
		g.Path, g.RawContent, g.ModifiedAt, g.Revision = "", "", 0, ""
		guides[id] = g
	}
	return guides
}
