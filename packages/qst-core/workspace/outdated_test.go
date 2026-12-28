package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
	"github.com/Carter907/quest/packages/qst-core/revision"
)

// Each save takes the revision it is based on and returns the new one.
func TestOutdatedSavesAreRejected(t *testing.T) {
	tests := []struct {
		name string
		file string
		read func(dir string) (string, error)
		save func(dir string, base string, text string) (string, error)
	}{
		{
			name: "guide", file: "01_Core/def_b.md",
			read: func(dir string) (string, error) {
				g, err := graph.GetGuide(dir, "def_b")
				if err != nil {
					return "", err
				}
				return g.Revision, nil
			},
			save: func(dir string, base string, text string) (string, error) {
				res, err := graph.SaveGuide(dir, graph.SaveGuideRequest{ID: "def_b", Scope: "definition", Body: text, BaseRevision: base})
				if err != nil {
					return "", err
				}
				return res.Guide.Revision, nil
			},
		},
		{
			name: "raw guide that can't be parsed", file: "01_Core/def_b.md",
			read: func(dir string) (string, error) {
				g, err := graph.GetGuide(dir, "def_b")
				if err != nil {
					return "", err
				}
				return g.Revision, nil
			},
			save: func(dir string, base string, text string) (string, error) {
				res, err := graph.SaveGuide(dir, graph.SaveGuideRequest{ID: "def_b", RawMode: true, RawContent: "---\nscope: [\n---\n" + text, BaseRevision: base})
				if err != nil {
					return "", err
				}
				return res.Guide.Revision, nil
			},
		},
		{
			name: "manifest", file: "manifest.yaml",
			read: func(dir string) (string, error) {
				g, err := graph.Load(dir)
				if err != nil {
					return "", err
				}
				return g.ManifestRevision, nil
			},
			save: func(dir string, base string, text string) (string, error) {
				input := graph.DefaultManifestInput(text, "")
				input.BaseRevision = base
				res, err := graph.UpdateManifest(dir, input)
				if err != nil {
					return "", err
				}
				return res.Graph.ManifestRevision, nil
			},
		},
		{
			name: "curriculum", file: "curriculums/core-track.yaml",
			read: func(dir string) (string, error) {
				c, err := curriculum.Get(dir, "core-track")
				if err != nil {
					return "", err
				}
				return c.Revision, nil
			},
			save: func(dir string, base string, text string) (string, error) {
				c, err := curriculum.Save(dir, "core-track", curriculum.CurriculumInputDTO{
					Title: text, Units: []curriculum.UnitInputDTO{{ID: "u1", Title: "Unit 1"}}, BaseRevision: base,
				})
				if err != nil {
					return "", err
				}
				return c.Revision, nil
			},
		},
		{
			name: "quiz", file: "quizzes/beta.yaml",
			read: func(dir string) (string, error) {
				q, err := quizzes.Get(dir, "beta")
				if err != nil {
					return "", err
				}
				return q.Revision, nil
			},
			save: func(dir string, base string, text string) (string, error) {
				q, err := quizzes.Save(dir, "beta", quizzes.QuizInputDTO{
					Title: text, Items: []quiz.QuizItemDTO{{ID: "q1", Type: "essay", Prompt: "Why?"}}, BaseRevision: base,
				})
				if err != nil {
					return "", err
				}
				return q.Revision, nil
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := setupCascadeWorkspace(t)
			writeFile(t, dir, "quizzes/beta.yaml", deleteQuizYAML)
			path := filepath.Join(dir, filepath.FromSlash(tt.file))
			first, err := tt.read(dir)
			if err != nil || first == "" {
				t.Fatalf("revision = %q, err = %v", first, err)
			}

			second, err := tt.save(dir, first, "mine")
			if err != nil {
				t.Fatalf("a save based on the current file failed: %v", err)
			}
			if reread, err := tt.read(dir); err != nil || reread != second || second == first {
				t.Fatalf("saved revision = %q, reread = %q, first = %q, err = %v", second, reread, first, err)
			}

			before := readFile(t, path)
			_, err = tt.save(dir, first, "outdated")
			if !errors.Is(err, revision.ErrChanged) {
				t.Fatalf("got error %v, want ErrChanged", err)
			}
			if readFile(t, path) != before {
				t.Error("the rejected save changed the file")
			}

			// An editor that knows nothing about revisions is caught too.
			if err := os.WriteFile(path, []byte(before+"\n"), 0o644); err != nil {
				t.Fatal(err)
			}
			if _, err := tt.save(dir, second, "outdated"); !errors.Is(err, revision.ErrChanged) {
				t.Errorf("got error %v after an outside edit, want ErrChanged", err)
			}

			if _, err := tt.save(dir, "", "unchecked"); err != nil {
				t.Errorf("a save without a base revision failed: %v", err)
			}
		})
	}
}

func TestQuestionRevisions(t *testing.T) {
	dir := setupCascadeWorkspace(t)
	// Written by hand, with an old type name and no choice IDs, which loading fills in.
	writeFile(t, dir, "items.yaml", `items:
  - id: q1
    guide_id: def_a
    type: choice
    prompt: One?
    choices: [{text: "Yes", correct: true}, {text: "No"}]
  - id: q2
    guide_id: def_b
    type: fill_in_the_blank
    prompt: "[b1] and [b2]"
    blanks: {b2: {type: numerical, value: 2}, b1: {type: text, answers: [one]}}
`)
	load := func(id string) (quiz.QuizItemDTO, string) {
		t.Helper()
		items, err := quiz.GetItems(dir, "")
		if err != nil {
			t.Fatal(err)
		}
		for _, item := range items {
			if item.ID == id {
				rev, err := quiz.ItemRevision(item)
				if err != nil {
					t.Fatal(err)
				}
				return item, rev
			}
		}
		t.Fatalf("question %q not found", id)
		return quiz.QuizItemDTO{}, ""
	}

	q1, rev1 := load("q1")
	q2, rev2 := load("q2")
	q1.Prompt = "One, changed?"
	if err := quiz.UpdateItem(dir, q1, rev1); err != nil {
		t.Fatal(err)
	}
	q2.Prompt = "[b1] then [b2]"
	if err := quiz.UpdateItem(dir, q2, rev2); err != nil {
		t.Fatalf("a change to another question blocked this one: %v", err)
	}

	before := readFile(t, filepath.Join(dir, "items.yaml"))
	q1.Prompt = "Outdated?"
	for name, base := range map[string]string{"outdated": rev1, "missing": ""} {
		if err := quiz.UpdateItem(dir, q1, base); !errors.Is(err, revision.ErrChanged) {
			t.Errorf("%s revision: got error %v, want ErrChanged", name, err)
		}
	}
	if err := quiz.CreateItem(dir, q1); err == nil || !strings.Contains(err.Error(), "already exists") {
		t.Errorf("reused ID: got error %v", err)
	}
	if readFile(t, filepath.Join(dir, "items.yaml")) != before {
		t.Error("a rejected save changed items.yaml")
	}

	items, err := quiz.GetEditableItems(dir, "def_b")
	if err != nil || len(items) != 1 || items[0].Revision == "" {
		t.Fatalf("GetEditableItems: got %+v, %v", items, err)
	}
	// The returned revision must match the saved question, including what saving fills in.
	edited := quiz.ItemEdit{Item: items[0].QuizItemDTO, BaseRevision: items[0].Revision}
	edited.Item.Prompt = "  [b1], then [b2]  "
	saved, err := quiz.SaveEditableItem(dir, edited)
	if err != nil {
		t.Fatal(err)
	}
	if _, want := load("q2"); saved != want || saved == edited.BaseRevision {
		t.Errorf("saved revision: got %q, want %q", saved, want)
	}
	if _, err := quiz.SaveEditableItem(dir, edited); !errors.Is(err, revision.ErrChanged) {
		t.Errorf("outdated question: got error %v, want ErrChanged", err)
	}

	_, current := load("q1")
	before = readFile(t, filepath.Join(dir, "items.yaml"))
	if err := quiz.DeleteUnchangedItem(dir, "q1", rev1); !errors.Is(err, revision.ErrChanged) {
		t.Errorf("outdated delete: got error %v, want ErrChanged", err)
	}
	if readFile(t, filepath.Join(dir, "items.yaml")) != before {
		t.Error("a rejected delete changed items.yaml")
	}
	if err := quiz.DeleteUnchangedItem(dir, "q1", current); err != nil {
		t.Fatal(err)
	}
	if err := quiz.DeleteUnchangedItem(dir, "q1", current); !errors.Is(err, revision.ErrChanged) {
		t.Errorf("deleting twice: got error %v, want ErrChanged", err)
	}
	if items, err := quiz.GetItems(dir, ""); err != nil || slices.ContainsFunc(items, func(q quiz.QuizItemDTO) bool { return q.ID == "q1" }) || len(items) == 0 {
		t.Errorf("after the delete: got %+v, %v", items, err)
	}
	if err := quiz.UpdateItem(dir, q1, current); !errors.Is(err, revision.ErrChanged) {
		t.Errorf("deleted question: got error %v, want ErrChanged", err)
	}
	if err := quiz.CreateItem(dir, q1); err != nil {
		t.Errorf("new question: %v", err)
	}
}
