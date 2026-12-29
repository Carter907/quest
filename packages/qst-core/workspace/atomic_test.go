package workspace

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/practice"
	"github.com/Carter907/quest/packages/qst-core/quiz"
)

// Overwriting a file in place also changes any hard link to it, while replacing the file leaves the link with the old
// contents. That shows whether an interrupted save could have left a partly written file.
func TestSavesReplaceFilesInsteadOfOverwriting(t *testing.T) {
	question := quiz.QuizItemDTO{
		ID: "new-question", GuideID: "def_b", Segment: "ALL", Type: "true_false", Prompt: "Beta?",
		Choices: []quiz.QuizChoiceDTO{{Text: "True", Correct: true}, {Text: "False"}},
	}
	const (
		items   = "items.yaml"
		history = ".practice_history.json"
		track   = "curriculums/core-track.yaml"
		beta    = "quizzes/beta.yaml"
		guide   = "01_Core/def_b.md"
	)
	rename := func(dir string) error {
		_, err := RenameGuide(dir, "def_b", "def_c")
		return err
	}
	remove := func(dir string) error {
		_, err := DeleteGuide(dir, "def_b", DeleteGuideOptions{UnlinkReferences: true, ItemAction: "delete"})
		return err
	}

	tests := []struct {
		name  string
		files []string
		save  func(dir string) error
	}{
		{"save question", []string{items}, func(dir string) error { return quiz.SaveItem(dir, question) }},
		{"delete question", []string{items}, func(dir string) error { return quiz.DeleteItem(dir, "b-question") }},
		{"record practice", []string{history}, func(dir string) error {
			return practice.RecordAttempt(dir, "b-question", "def_b", true)
		}},
		{"record quiz", []string{history}, func(dir string) error {
			return practice.RecordQuizAttempt(dir, "beta", "b-in-quiz", true)
		}},
		{"check curriculum item", []string{history}, func(dir string) error {
			_, err := practice.SetCurriculumCheck(dir, "core-track::u1::guide::def_b", true)
			return err
		}},
		{"rename curriculum progress", []string{history}, func(dir string) error {
			_, err := practice.RenameCurriculumRefs(dir, "core-track", "new-track")
			return err
		}},
		{"reset curriculum progress", []string{history}, func(dir string) error {
			_, err := practice.DeleteCurriculumChecks(dir, "core-track")
			return err
		}},
		{"save curriculum", []string{track}, func(dir string) error {
			_, err := curriculum.Save(dir, "core-track", curriculum.CurriculumInputDTO{
				Title: "Changed", Units: []curriculum.UnitInputDTO{{ID: "u1", Title: "Unit 1"}},
			})
			return err
		}},
		{"save raw guide", []string{guide}, func(dir string) error {
			res, err := graph.SaveGuide(dir, graph.SaveGuideRequest{ID: "def_b", RawMode: true, RawContent: "changed"})
			if err == nil && !res.Saved {
				err = fmt.Errorf("not saved: %+v", res.Validation)
			}
			return err
		}},
		{"rename guide", []string{items, history, track, beta}, rename},
		{"delete guide", []string{items, history, track, beta}, remove},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := setupCascadeWorkspace(t)
			writeFile(t, dir, beta, deleteQuizYAML)
			writeFile(t, dir, track, "id: core-track\ntitle: Core\nunits:\n  - id: u1\n    title: Unit 1\n    guides: [def_a, def_b]\n")
			old := question
			old.ID = "b-question"
			if err := quiz.SaveItem(dir, old); err != nil {
				t.Fatal(err)
			}
			if err := practice.RecordAttempt(dir, "b-question", "def_b", false); err != nil {
				t.Fatal(err)
			}
			if _, err := practice.SetCurriculumCheck(dir, "core-track::u1::guide::def_a", true); err != nil {
				t.Fatal(err)
			}

			links := t.TempDir()
			before := make(map[string]string)
			for _, name := range tt.files {
				path := filepath.Join(dir, filepath.FromSlash(name))
				if err := os.Link(path, filepath.Join(links, filepath.Base(name))); err != nil {
					t.Skipf("hard links aren't available: %v", err)
				}
				before[name] = readFile(t, path)
			}

			if err := tt.save(dir); err != nil {
				t.Fatal(err)
			}

			for _, name := range tt.files {
				if readFile(t, filepath.Join(dir, filepath.FromSlash(name))) == before[name] {
					t.Errorf("%s didn't change, so this test proves nothing", name)
				}
				if readFile(t, filepath.Join(links, filepath.Base(name))) != before[name] {
					t.Errorf("%s was overwritten in place", name)
				}
			}
		})
	}
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}
