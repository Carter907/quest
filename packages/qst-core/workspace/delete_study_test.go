package workspace

import (
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
)

const deleteQuizYAML = `# Quiz comment
title: Betas
related_guides: [def_a, def_b]
items:
  - id: b-in-quiz
    guide_id: def_b
    type: true_false
    prompt: Beta?
    choices:
      - text: "True"
        correct: true
      - text: "False"
        correct: false
`

func TestDeleteGuideUpdatesQuizzesAndCurriculums(t *testing.T) {
	for _, unlink := range []bool{true, false} {
		dir := setupCascadeWorkspace(t)
		id := "def_b"
		if !unlink {
			// Without unlinking, only a guide that no other guide or tour names can be deleted.
			id = "extra"
			writeFile(t, dir, "extra.md", "---\nscope: definition\ntags: []\n---\n# Extra\n")
			writeFile(t, dir, "curriculums/core-track.yaml", "id: core-track\ntitle: Core\nunits:\n  - id: u1\n    title: Unit 1\n    guides: [def_a, extra]\n")
		}
		writeFile(t, dir, "quizzes/beta.yaml", strings.ReplaceAll(deleteQuizYAML, "def_b", id))

		preview, err := PreviewDeleteGuide(dir, id, unlink)
		if err != nil || !preview.CanProceed {
			t.Fatalf("preview = %+v, err = %v", preview, err)
		}
		want := quizzes.GuideRefImpactDTO{QuizTitle: "Betas", FilePath: filepath.Join(dir, "quizzes", "beta.yaml"), Related: true, QuestionCount: 1}
		if len(preview.QuizRefs) != 1 || preview.QuizRefs[0] != want {
			t.Errorf("QuizRefs = %+v, want %+v", preview.QuizRefs, want)
		}

		if res, err := DeleteGuide(dir, id, DeleteGuideOptions{UnlinkReferences: unlink, ItemAction: "delete"}); err != nil || !res.Saved {
			t.Fatalf("res = %+v, err = %v", res, err)
		}

		left := 2
		wantQuiz := strings.ReplaceAll(deleteQuizYAML, "def_b", id)
		if unlink {
			left = 1
			wantQuiz = strings.Replace(wantQuiz, "[def_a, def_b]", "[def_a]", 1)
		}
		if got := readFiles(t, dir)["quizzes/beta.yaml"]; got != wantQuiz {
			t.Errorf("unlink=%v: quiz:\n%s\nwant:\n%s", unlink, got, wantQuiz)
		}
		track, err := curriculum.Get(dir, "core-track")
		if err != nil || len(track.Units[0].Guides) != left || track.Units[0].Guides[0].ID != "def_a" {
			t.Errorf("unlink=%v: curriculum = %+v, err = %v", unlink, track, err)
		}
	}
}

func TestRenameAndDeleteChangeNothingIfAFileCantBeRead(t *testing.T) {
	rename := func(dir string) error {
		_, err := RenameGuide(dir, "def_b", "def_c")
		return err
	}
	remove := func(dir string) error {
		_, err := DeleteGuide(dir, "def_b", DeleteGuideOptions{UnlinkReferences: true, ItemAction: "delete"})
		return err
	}
	// Deleting keeps the notes, so it doesn't need to read them.
	tests := []struct {
		name, content string
		ops           map[string]func(string) error
	}{
		{"items.yaml", "items: [unclosed\n", map[string]func(string) error{"rename": rename, "delete": remove}},
		{"quizzes/z.yaml", "items: [unclosed\n", map[string]func(string) error{"rename": rename, "delete": remove}},
		{"curriculums/z.yaml", "units: [unclosed\n", map[string]func(string) error{"rename": rename, "delete": remove}},
		{".practice_history.json", "{", map[string]func(string) error{"rename": rename, "delete": remove}},
		{".notes.json", "{", map[string]func(string) error{"rename": rename}},
	}
	for _, tt := range tests {
		for op, run := range tt.ops {
			t.Run(op+" beside "+tt.name, func(t *testing.T) {
				dir := setupCascadeWorkspace(t)
				writeFile(t, dir, "quizzes/beta.yaml", deleteQuizYAML)
				writeFile(t, dir, tt.name, tt.content)
				before := readFiles(t, dir)

				if err := run(dir); err == nil || !strings.Contains(err.Error(), "nothing was changed") {
					t.Errorf("err = %v", err)
				}
				after := readFiles(t, dir)
				for _, path := range slices.Sorted(maps.Keys(before)) {
					if after[path] != before[path] {
						t.Errorf("%s changed", path)
					}
				}
				if len(after) != len(before) {
					t.Errorf("files = %v, want %v", slices.Sorted(maps.Keys(after)), slices.Sorted(maps.Keys(before)))
				}
			})
		}
	}
}

func writeFile(t *testing.T, dir, name, content string) {
	t.Helper()
	path := filepath.Join(dir, filepath.FromSlash(name))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func readFiles(t *testing.T, dir string) map[string]string {
	t.Helper()
	files := make(map[string]string)
	err := fs.WalkDir(os.DirFS(dir), ".", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := os.ReadFile(filepath.Join(dir, path))
		files[filepath.ToSlash(path)] = string(data)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return files
}
