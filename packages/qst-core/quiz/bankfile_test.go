package quiz

import (
	"os"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
)

const handWritten = `# Reviewed by the author.
items:
  # Easy ones first
  - id: loop
    guide_id: Loops
    segment: "## Counting"
    type: multiple_choice
    prompt: 'How many times?'   # check the bound
    difficulty: easy
    choices:
      - text: "Three"
        correct: true
      - {text: Four, correct: false, note: off by one}

  # Then the code
  - id: code
    guide_id: Arrays
    segment: 1-2
    type: essay
    prompt: |
      Explain this:
      # not a comment

  # The last one
  - id: last
    guide_id: Loops
    segment: 3-4
    type: essay
    prompt: Why?
owner: someone
`

// edit makes a change to handWritten, or to the given file, and returns the result.
func edit(t *testing.T, file string, change func(dir string) error) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.WriteFile(getItemsFilePath(dir), []byte(file), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := change(dir); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(getItemsFilePath(dir))
	if err != nil {
		t.Fatal(err)
	}
	return string(got)
}

// update saves one question after change edits it.
func update(id string, change func(*QuizItemDTO)) func(dir string) error {
	return func(dir string) error {
		items, err := GetItems(dir, "")
		if err != nil {
			return err
		}
		for _, item := range items {
			if item.ID == id {
				rev, err := ItemRevision(item)
				if err != nil {
					return err
				}
				change(&item)
				return UpdateItem(dir, item, rev)
			}
		}
		return os.ErrNotExist
	}
}

func TestSavingChangesOnlyTheLinesItMust(t *testing.T) {
	essay := QuizItemDTO{ID: "new", GuideID: "Loops", Segment: "5-6", Type: "essay", Prompt: "New?", CreatedAt: "2026-01-02T03:04:05Z"}
	appended := `  - id: new
    guide_id: Loops
    segment: 5-6
    scope: ""
    type: essay
    prompt: New?
    created_at: "2026-01-02T03:04:05Z"
`
	for name, tc := range map[string]struct {
		change   func(dir string) error
		old, new string
	}{
		"nothing": {update("loop", func(*QuizItemDTO) {}), "", ""},
		"a value keeps its quotes and comment": {
			update("loop", func(q *QuizItemDTO) { q.Prompt = "How often?" }),
			"'How many times?'   # check the bound", "'How often?' # check the bound",
		},
		"a choice keeps fields we don't know": {
			update("loop", func(q *QuizItemDTO) { q.Choices[1].Text = "Five" }),
			"{text: Four, correct: false, note: off by one}", "{text: Five, correct: false, note: off by one}",
		},
		"a new choice": {
			update("loop", func(q *QuizItemDTO) { q.Choices = append(q.Choices, QuizChoiceDTO{Text: "Five"}) }),
			"note: off by one}\n", "note: off by one}\n      - id: c3\n        text: Five\n        correct: false\n",
		},
		"a new field": {
			update("last", func(q *QuizItemDTO) { q.Solution = "Because:\n- one" }),
			"prompt: Why?\n", "prompt: Why?\n    solution: |-\n      Because:\n      - one\n",
		},
		"text that looks like a comment": {
			update("code", func(q *QuizItemDTO) { q.Prompt = "Plain?" }),
			"prompt: |\n      Explain this:\n      # not a comment\n", "prompt: Plain?\n",
		},
		"a new question": {
			func(dir string) error { return CreateItem(dir, essay) },
			"prompt: Why?\n", "prompt: Why?\n" + appended,
		},
		"a deleted question": {
			func(dir string) error { return DeleteItem(dir, "code") },
			"  - id: code\n    guide_id: Arrays\n    segment: 1-2\n    type: essay\n    prompt: |\n      Explain this:\n      # not a comment\n", "",
		},
		"a question that isn't there": {func(dir string) error { return DeleteItem(dir, "gone") }, "", ""},
		"a renamed guide": {
			func(dir string) error { return apply(PlanGuideRename(dir, "Arrays", "Lists")) },
			"guide_id: Arrays", "guide_id: Lists",
		},
	} {
		t.Run(name, func(t *testing.T) {
			want := handWritten
			if tc.old != "" {
				want = strings.Replace(handWritten, tc.old, tc.new, 1)
				if want == handWritten {
					t.Fatalf("handWritten doesn't have %q", tc.old)
				}
			}
			if got := edit(t, handWritten, tc.change); got != want {
				t.Errorf("got:\n%s\nwant:\n%s", got, want)
			}
			// Windows line endings stay too.
			crlf := func(s string) string { return strings.ReplaceAll(s, "\n", "\r\n") }
			if got := edit(t, crlf(handWritten), tc.change); got != crlf(want) {
				t.Errorf("with CRLF, got:\n%q\nwant:\n%q", got, crlf(want))
			}
		})
	}
}

func TestDeletingEveryQuestionOfAGuide(t *testing.T) {
	got := edit(t, handWritten, func(dir string) error {
		return apply(PlanGuideRemoval(dir, "Loops"))
	})
	start, end := strings.Index(handWritten, "  - id: loop"), strings.Index(handWritten, "\n  # Then the code")
	want := handWritten[:start] + handWritten[end:]
	want = want[:strings.Index(want, "  - id: last")] + "owner: someone\n"
	if got != want {
		t.Errorf("got:\n%s\nwant:\n%s", got, want)
	}
}

func TestSavingUnusualLayouts(t *testing.T) {
	add := func(dir string) error {
		return CreateItem(dir, QuizItemDTO{ID: "new", GuideID: "Loops", Type: "essay", Prompt: "New?"})
	}
	for name, tc := range map[string]struct {
		file   string
		change func(dir string) error
		ids    string
		keeps  []string
	}{
		"no final newline":  {"items:\n- id: a\n  type: essay\n  prompt: A?", add, "a new", []string{"items:\n- id: a\n  type: essay\n  prompt: A?\n- id: new\n"}},
		"no questions":      {"# Notes\ntitle: Bank\n", add, "new", []string{"# Notes\ntitle: Bank\nitems:\n"}},
		"empty list":        {"items: [] # none yet\ntitle: Bank\n", add, "new", []string{"title: Bank\n"}},
		"only comments":     {"# Notes\n", add, "new", []string{"# Notes\n"}},
		"JSON":              {`{"items": [{"id": "a", "type": "essay", "prompt": "A?", "level": 2}]}`, add, "a new", []string{"level"}},
		"list in one line":  {"# Notes\nitems: [{id: a, type: essay, prompt: \"A?\", level: 2}]\n", add, "a new", []string{"# Notes\n", "level: 2"}},
		"dash on its own":   {"items:\n-\n  id: a\n  type: essay\n  prompt: A?\n  level: 2\n", update("a", func(q *QuizItemDTO) { q.Prompt = "B?" }), "a", []string{"-\n  id: a\n", "prompt: B?\n  level: 2\n"}},
		"anchor":            {"items:\n  - &q\n    id: a\n    type: essay\n    prompt: A?\n    level: 2\n", update("a", func(q *QuizItemDTO) { q.Prompt = "B?" }), "a", []string{"prompt: B?\n", "level: 2\n"}},
		"later document":    {"items:\n  - id: a\n    type: essay\n    prompt: A?\n---\nother: 1\n", add, "a new", []string{"\n---\nother: 1\n"}},
		"deleted last one":  {"# Notes\nitems:\n  - id: a\n    type: essay\n    prompt: A?\ntitle: Bank\n", func(dir string) error { return DeleteItem(dir, "a") }, "", []string{"# Notes\nitems: []\ntitle: Bank\n"}},
		"two with the same": {"items:\n  - id: a\n    type: essay\n    prompt: A?\n  - id: a\n    type: essay\n    prompt: B?\n  - id: b\n    type: essay\n    prompt: C?\n", func(dir string) error { return DeleteItem(dir, "a") }, "b", nil},
	} {
		t.Run(name, func(t *testing.T) {
			got := edit(t, tc.file, tc.change)
			items, err := parseBank([]byte(got))
			if err != nil {
				t.Fatal(err)
			}
			ids := make([]string, len(items))
			for i, item := range items {
				ids[i] = item.ID
			}
			if strings.Join(ids, " ") != tc.ids {
				t.Errorf("got questions %v, want %s", ids, tc.ids)
			}
			for _, text := range tc.keeps {
				if !strings.Contains(got, text) {
					t.Errorf("%q is missing from:\n%s", text, got)
				}
			}
		})
	}
}

// Deleting the question with an anchor would break the one that refers to it.
func TestSavingRefusesToBreakTheFile(t *testing.T) {
	file := "items:\n  - id: a\n    type: essay\n    prompt: &p Shared?\n  - id: b\n    type: essay\n    prompt: *p\n"
	got := edit(t, file, func(dir string) error {
		if err := DeleteItem(dir, "a"); err == nil {
			t.Error("expected an error")
		}
		return nil
	})
	if got != file {
		t.Errorf("items.yaml was changed to:\n%s", got)
	}
}

// apply writes the files of a plan.
func apply(files map[string][]byte, err error) error {
	if err != nil {
		return err
	}
	return atomicfile.WriteAll(files)
}
