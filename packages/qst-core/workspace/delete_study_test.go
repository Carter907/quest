package workspace

import (
	"io/fs"
	"maps"
	"os"
	"path/filepath"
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

func TestDeleteGuideChangesNothingIfAStudyFileFails(t *testing.T) {
	for _, name := range []string{"quizzes/z.yaml", "curriculums/z.yaml"} {
		dir := setupCascadeWorkspace(t)
		writeFile(t, dir, "quizzes/beta.yaml", deleteQuizYAML)
		writeFile(t, dir, name, "units: [unclosed\n")
		before := readFiles(t, dir)

		_, err := DeleteGuide(dir, "def_b", DeleteGuideOptions{UnlinkReferences: true, ItemAction: "delete"})
		if err == nil || !strings.Contains(err.Error(), "z.yaml") {
			t.Errorf("%s: err = %v, want one naming the file", name, err)
		}
		if after := readFiles(t, dir); !maps.Equal(before, after) {
			t.Errorf("%s: files changed", name)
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
