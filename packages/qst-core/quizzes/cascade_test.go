package quizzes

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
)

// change is what a quiz says before and after.
type change struct{ before, after string }

func TestRenameGuideRefs(t *testing.T) {
	const untouched = "related_guides:   [Other]   # odd spacing stays\n"
	files := map[string]change{
		"one.yaml": {
			"# Mine\ntitle: Old\nrelated_guides: [Old, Older, 'Old'] # c\nitems:\n  - id: a\n    guide_id: Old\n    prompt: Old\n  - id: b\n",
			"# Mine\ntitle: Old\nrelated_guides: ['New, it''s', Older, 'New, it''s'] # c\nitems:\n  - id: a\n    guide_id: 'New, it''s'\n    prompt: Old\n  - id: b\n",
		},
		"unit/two.yml": {"related_guides:\n  - Old\n", "related_guides:\n  - 'New, it''s'\n"},
		"spaced.yaml": {
			"title:   Mine\n\n# Guides\nrelated_guides:\n    - Older\n\n    # why\n    - \"Old\"   # c\n\nitems:\n- id: a\n  guide_id:   'Old'\n\n- {id: b,  guide_id: Old}\n",
			"title:   Mine\n\n# Guides\nrelated_guides:\n    - Older\n\n    # why\n    - \"New, it's\"   # c\n\nitems:\n- id: a\n  guide_id:   'New, it''s'\n\n- {id: b,  guide_id: 'New, it''s'}\n",
		},
		"other.yaml":  {untouched, untouched},
		".draft.yaml": {"related_guides: [Old]\n", "related_guides: [Old]\n"},
		"empty.yaml":  {"", ""},
	}
	dir := t.TempDir()
	writeBefore(t, dir, files)

	plan, err := PlanGuideRename(dir, "Old", "New, it's")
	if err != nil || len(plan) != 3 {
		t.Errorf("%d files planned, err = %v, want 3", len(plan), err)
	}
	if err := apply(plan, err); err != nil {
		t.Fatal(err)
	}
	checkAfter(t, dir, files)

	if plan, err := PlanGuideRename(t.TempDir(), "Old", "New"); err != nil || len(plan) != 0 {
		t.Errorf("without quizzes: %d files planned, err = %v", len(plan), err)
	}
}

func TestPlanGuideRemoval(t *testing.T) {
	const question = "items:\n  - id: a\n    guide_id: Old\n"
	files := map[string]change{
		"block.yaml": {
			"title:   Mine\n\nrelated_guides:\n    - Older\n\n    # about it\n    - Old   # c\n\n    - Other\n\n" + question,
			"title:   Mine\n\nrelated_guides:\n    - Older\n\n    # about it\n\n    - Other\n\n" + question,
		},
		"flow.yml":      {"related_guides: ['Old',  \"Other\"]\r\n\r\ntitle: T\r\n", "related_guides: [\"Other\"]\r\n\r\ntitle: T\r\n"},
		"unit/one.yaml": {"related_guides:\n- Old\n\ntitle: T\n", "related_guides: []\n\ntitle: T\n"},
		"question.yaml": {question, question},
	}
	dir := t.TempDir()
	writeBefore(t, dir, files)

	plan, err := PlanGuideRemoval(dir, "Old")
	if err != nil || len(plan) != 3 {
		t.Errorf("%d files planned, err = %v, want 3", len(plan), err)
	}
	if err := apply(plan, err); err != nil {
		t.Fatal(err)
	}
	checkAfter(t, dir, files)
}

func writeBefore(t *testing.T, dir string, files map[string]change) {
	t.Helper()
	for name, f := range files {
		path := filepath.Join(dir, "quizzes", filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(f.before), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func checkAfter(t *testing.T, dir string, files map[string]change) {
	t.Helper()
	for name, f := range files {
		got, err := os.ReadFile(filepath.Join(dir, "quizzes", filepath.FromSlash(name)))
		if err != nil {
			t.Fatal(err)
		}
		if string(got) != f.after {
			t.Errorf("%s:\n%s\nwant:\n%s", name, got, f.after)
		}
	}
}

// apply writes the files of a plan.
func apply(files map[string][]byte, err error) error {
	if err != nil {
		return err
	}
	return atomicfile.WriteAll(files)
}
