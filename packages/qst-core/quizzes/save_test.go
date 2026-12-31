package quizzes

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/quiz"
)

func sampleQuiz() QuizInputDTO {
	two := 2.0
	return QuizInputDTO{
		ID: "limits", Title: " Limits ", Description: "Warm up.\nThen try these.",
		Tags: []string{"calculus", " "}, RelatedGuides: []string{"Limit"},
		Items: []quiz.QuizItemDTO{
			{ID: "q1", Type: "multiple_choice", Prompt: "Pick one: $x \\to 0$", Choices: []quiz.QuizChoiceDTO{
				{ID: "c1", Text: "Yes", Correct: true, Feedback: "Right"}, {ID: "c2", Text: "No"},
			}},
			{ID: "q2", Type: "numerical", Prompt: "1 + 1", Numeric: &quiz.NumericSpecDTO{Value: &two}, GuideID: "Limit", Segment: "## Meaning"},
		},
	}
}

func quizFiles(t *testing.T, dir string) []string {
	t.Helper()
	files := []string{}
	if err := walkQuizFiles(dir, func(path string) error {
		rel, err := filepath.Rel(quizzesDir(dir), path)
		files = append(files, filepath.ToSlash(rel))
		return err
	}); err != nil {
		t.Fatal(err)
	}
	return files
}

func TestCreateQuiz(t *testing.T) {
	dir := t.TempDir()
	created, err := Create(dir, CreateQuizRequest{FolderPath: "unit 1/warm-ups", Quiz: sampleQuiz()})
	if err != nil {
		t.Fatal(err)
	}
	if files := quizFiles(t, dir); !reflect.DeepEqual(files, []string{"unit 1/warm-ups/limits.yaml"}) {
		t.Fatalf("files = %v", files)
	}
	loaded, err := Get(dir, "limits")
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(created, loaded) {
		t.Errorf("Create returned %+v, but the file holds %+v", created, loaded)
	}
	want := sampleQuiz()
	if loaded.Title != "Limits" || loaded.Description != want.Description || loaded.FolderPath != "unit 1/warm-ups" ||
		!reflect.DeepEqual(loaded.Tags, []string{"calculus"}) || !reflect.DeepEqual(loaded.RelatedGuides, want.RelatedGuides) {
		t.Errorf("loaded = %+v", loaded)
	}
	if !reflect.DeepEqual(loaded.Items, want.Items) {
		t.Errorf("items = %+v, want %+v", loaded.Items, want.Items)
	}

	data, err := os.ReadFile(loaded.FilePath)
	if err != nil {
		t.Fatal(err)
	}
	// Only the second question names a guide.
	for _, field := range []string{"guide_id:", "segment:"} {
		if n := strings.Count(string(data), field); n != 1 {
			t.Errorf("%s appears %d times, want 1:\n%s", field, n, data)
		}
	}
	if strings.Contains(string(data), "scope:") {
		t.Errorf("an empty scope was written:\n%s", data)
	}
}

func TestInvalidQuizzesAreNotWritten(t *testing.T) {
	tests := []struct {
		name   string
		change func(req *CreateQuizRequest)
		want   string
	}{
		{"no id", func(r *CreateQuizRequest) { r.Quiz.ID = " " }, "id cannot be empty"},
		{"id with a path", func(r *CreateQuizRequest) { r.Quiz.ID = "../limits" }, "invalid filename"},
		{"id with a key separator", func(r *CreateQuizRequest) { r.Quiz.ID = "a::b" }, "'::'"},
		{"id reserved on Windows", func(r *CreateQuizRequest) { r.Quiz.ID = "Aux" }, "reserved filename on Windows"},
		{"folder reserved on Windows", func(r *CreateQuizRequest) { r.FolderPath = "sets/nul" }, "reserved filename on Windows"},
		{"folder outside quizzes", func(r *CreateQuizRequest) { r.FolderPath = "../guides" }, "invalid folder"},
		{"hidden folder", func(r *CreateQuizRequest) { r.FolderPath = ".drafts" }, "invalid folder"},
		{"no title", func(r *CreateQuizRequest) { r.Quiz.Title = "" }, "title cannot be empty"},
		{"no questions", func(r *CreateQuizRequest) { r.Quiz.Items = nil }, "at least one question"},
		{"question without an id", func(r *CreateQuizRequest) { r.Quiz.Items[1].ID = "" }, "question 2 needs an id"},
		{"repeated question id", func(r *CreateQuizRequest) { r.Quiz.Items[1].ID = "q1" }, "duplicate item id"},
		{"no correct choice", func(r *CreateQuizRequest) { r.Quiz.Items[0].Choices[0].Correct = false }, `item "q1"`},
		{"reused id in another case", func(r *CreateQuizRequest) { r.Quiz.ID = "TAKEN" }, "already exists"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			taken := sampleQuiz()
			taken.ID = "taken"
			if _, err := Create(dir, CreateQuizRequest{Quiz: taken}); err != nil {
				t.Fatal(err)
			}
			req := CreateQuizRequest{Quiz: sampleQuiz()}
			tt.change(&req)
			if _, err := Create(dir, req); err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Errorf("got error %v, want one with %q", err, tt.want)
			}
			if files := quizFiles(t, dir); !reflect.DeepEqual(files, []string{"taken.yaml"}) {
				t.Errorf("files = %v", files)
			}
		})
	}
}

func TestSaveQuizKeepsFileAndIDs(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(quizzesDir(dir), "unit 1", "old.yml")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	// Written by hand, without IDs, so they come from the file name and question order.
	if err := os.WriteFile(path, []byte("title: Old\nitems:\n  - {type: essay, prompt: First}\n  - {type: essay, prompt: Second}\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	old, err := Get(dir, "unit 1/old")
	if err != nil {
		t.Fatal(err)
	}

	// Swapping the questions must not swap their IDs, because progress is saved under them.
	input := QuizInputDTO{ID: "ignored", Title: "New", Items: []quiz.QuizItemDTO{old.Items[1], old.Items[0]}, BaseRevision: old.Revision}
	if _, err := Save(dir, "unit 1/old", input); err != nil {
		t.Fatal(err)
	}
	saved, err := Get(dir, "unit 1/old")
	if err != nil {
		t.Fatal(err)
	}
	if saved.FilePath != path || saved.Title != "New" || len(saved.Items) != 2 ||
		saved.Items[0].ID != "unit 1/old__2" || saved.Items[0].Prompt != "Second" || saved.Items[1].ID != "unit 1/old__1" {
		t.Errorf("saved = %+v", saved)
	}

	before, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	input = QuizInputDTO{Title: "Broken", Items: []quiz.QuizItemDTO{{ID: "q1", Type: "essay"}}}
	if _, err := Save(dir, "unit 1/old", input); err == nil {
		t.Error("expected an error for a question without a prompt")
	}
	if after, err := os.ReadFile(path); err != nil || string(after) != string(before) {
		t.Errorf("a rejected save changed the file (err = %v):\n%s", err, after)
	}
	if _, err := Save(dir, "missing", sampleQuiz()); err == nil || !strings.Contains(err.Error(), "not found") {
		t.Errorf("missing quiz: got error %v", err)
	}
}

func TestRenameQuizKeepsTheRestOfTheFile(t *testing.T) {
	// Writing the solution again adds a blank line to it.
	const question = "type:   essay   # c\n    prompt: \"Why?\"\n\n    solution: >\n      one\n        two\n      three\n"
	tests := []struct{ name, before, after string }{
		{
			"ids",
			"# Mine\nid:   'old'   # c\n\ntitle: old\nitems:\n  - id: old__1\n    " + question,
			"# Mine\nid:   'new'   # c\n\ntitle: old\nitems:\n  - id: old__1\n    " + question,
		},
		{
			"no ids",
			"# Mine\ntitle:   old\n\nitems:\n  # first\n  - " + question + "\n  -\n  - {type: essay,  prompt: b}\n",
			"# Mine\nid: new\ntitle:   old\n\nitems:\n  # first\n  - id: old__1\n    " + question +
				"\n  -\n  - {id: old__2, type: essay,  prompt: b}\n",
		},
	}
	for _, tt := range tests {
		for _, newline := range []string{"\n", "\r\n"} {
			t.Run(tt.name, func(t *testing.T) {
				dir := t.TempDir()
				path := filepath.Join(quizzesDir(dir), "old.yaml")
				if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(path, []byte(strings.ReplaceAll(tt.before, "\n", newline)), 0o644); err != nil {
					t.Fatal(err)
				}
				if err := Rename(dir, "old", "new"); err != nil {
					t.Fatal(err)
				}
				got, err := os.ReadFile(filepath.Join(quizzesDir(dir), "new.yaml"))
				if err != nil {
					t.Fatal(err)
				}
				if want := strings.ReplaceAll(tt.after, "\n", newline); string(got) != want {
					t.Errorf("got:\n%s\nwant:\n%s", got, want)
				}
			})
		}
	}
}
