package quizzes

import (
	"os"
	"path/filepath"
	"testing"
)

func TestRenameGuideRefs(t *testing.T) {
	const untouched = "related_guides:   [Other]   # odd spacing stays\n"
	files := map[string]struct{ before, after string }{
		"one.yaml": {
			"# Mine\ntitle: Old\nrelated_guides: [Old, Older, 'Old'] # c\nitems:\n  - id: a\n    guide_id: Old\n    prompt: Old\n  - id: b\n",
			"# Mine\ntitle: Old\nrelated_guides: ['New, it''s', Older, 'New, it''s'] # c\nitems:\n  - id: a\n    guide_id: New, it's\n    prompt: Old\n  - id: b\n",
		},
		"unit/two.yml": {"related_guides:\n  - Old\n", "related_guides:\n  - New, it's\n"},
		"other.yaml":   {untouched, untouched},
		".draft.yaml":  {"related_guides: [Old]\n", "related_guides: [Old]\n"},
		"empty.yaml":   {"", ""},
	}
	dir := t.TempDir()
	for name, f := range files {
		path := filepath.Join(dir, "quizzes", filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(f.before), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	count, err := RenameGuideRefs(dir, "Old", "New, it's")
	if err != nil || count != 4 {
		t.Errorf("count = %d, err = %v, want 4", count, err)
	}
	for name, f := range files {
		got, err := os.ReadFile(filepath.Join(dir, "quizzes", filepath.FromSlash(name)))
		if err != nil {
			t.Fatal(err)
		}
		if string(got) != f.after {
			t.Errorf("%s:\n%s\nwant:\n%s", name, got, f.after)
		}
	}

	if count, err := RenameGuideRefs(t.TempDir(), "Old", "New"); err != nil || count != 0 {
		t.Errorf("without quizzes: count = %d, err = %v", count, err)
	}
}
