package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/graph"
)

const twoChoices = "choices: [{text: a, correct: true}, {text: b, correct: false}]"

// checkGraph writes files into a graph with the guides Arrays and Loops, where Arrays needs Loops, and checks it.
func checkGraph(t *testing.T, files map[string]string) *graph.ValidationResultDTO {
	t.Helper()
	dir := t.TempDir()
	writeFile(t, dir, "manifest.yaml", "title: Test\nscopes: [concept]\n")
	writeFile(t, dir, "Loops.md", "---\nscope: concept\nprerequisites: []\nsub_guides: []\n---\n# Loops\n\n## While\n\nText.\n")
	writeFile(t, dir, "Arrays.md", "---\nscope: concept\nprerequisites: [Loops]\nsub_guides: []\n---\n# Arrays\n")
	for name, content := range files {
		if err := os.MkdirAll(filepath.Dir(filepath.Join(dir, name)), 0o755); err != nil {
			t.Fatal(err)
		}
		writeFile(t, dir, name, content)
	}
	res, err := Check(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, issue := range res.Issues {
		if strings.Contains(issue.Message, dir) {
			t.Errorf("the message shows where the graph is: %s", issue.Message)
		}
	}
	return res
}

// wantIssue checks that the only issue is the given one, or that there are none if message is empty.
func wantIssue(t *testing.T, res *graph.ValidationResultDTO, severity string, message string) {
	t.Helper()
	if message == "" {
		if len(res.Issues) != 0 || !res.Valid {
			t.Errorf("unexpected issues: %+v", res.Issues)
		}
		return
	}
	if len(res.Issues) != 1 || res.Issues[0].Severity != severity || !strings.Contains(res.Issues[0].Message, message) {
		t.Errorf("got issues %+v, want one %s with %q", res.Issues, severity, message)
	}
	if res.Valid != (severity == "warning") {
		t.Errorf("Valid = %v with one %s", res.Valid, severity)
	}
}

func TestCheckQuestions(t *testing.T) {
	tests := []struct {
		name, fields, message string
	}{
		{"choices", twoChoices, ""},
		{"segment and scope", "segment: '## While', scope: concept, " + twoChoices, ""},
		{"numeric value", "type: numerical, numeric: {value: 0, tolerance: 1e-3}, solution: s", ""},
		{"numeric range", "type: numeric, numeric: {min: 0, max: 2}, feedback: s", ""},
		{"math", "type: math, math: {answer: 2x}, solution: s", ""},
		{"spelling", "type: spelling, spelling: {answer: while, mask: wh_le}", ""},
		{"matching", "type: matching, pairs: [{prompt: a, target: 0}, {prompt: b, target: 1}]", ""},
		{"ordering", "type: ordering, items: [0, 1]", ""},
		{"text blank", "type: fill_in_the_blank, blanks: {b1: {answers: [while]}}", ""},
		{"dropdown blank", "type: fill_in_the_blank, blanks: {b1: {type: dropdown, options: [0, 1], correct: 0}}", ""},

		{"unknown type", "type: quiz", "unsupported question type"},
		{"two correct choices", "choices: [{text: a, correct: true}, {text: b, correct: true}]", "only one is allowed"},
		{"incomplete pair", "type: matching, pairs: [{prompt: a, target: 0}, {prompt: b, target: 1}, {prompt: c}]", "every pair needs"},
		{"blank not in the prompt", "type: fill_in_the_blank, blanks: {b2: {answers: [x]}}", "[b2] is not in the prompt"},
		{"unknown blank type", "type: fill_in_the_blank, blanks: {b1: {type: number, answers: [x]}}", "unknown type \"number\""},
		{"one real option", "type: fill_in_the_blank, blanks: {b1: {type: dropdown, options: [a, ''], correct: a}}", "2 non-empty options"},
		{"correct not an option", "type: fill_in_the_blank, blanks: {b1: {type: dropdown, options: [a, b], correct: c}}", "isn't one of its options"},
		{"segment not found", "segment: '## Until', " + twoChoices, "not found in guide body"},
		{"other scope", "scope: topic, " + twoChoices, "scope \"topic\" differs"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			res := checkGraph(t, map[string]string{
				"items.yaml": "items:\n  - {id: q1, guide_id: Loops, prompt: 'Say [b1]', " + tt.fields + "}\n",
			})
			wantIssue(t, res, "error", tt.message)
		})
	}

	t.Run("no solution", func(t *testing.T) {
		res := checkGraph(t, map[string]string{"items.yaml": "items:\n  - {id: q1, guide_id: Loops, prompt: p, type: essay}\n"})
		wantIssue(t, res, "warning", "no solution or feedback")
	})
}

func TestCheckFiles(t *testing.T) {
	question := "{id: q1, guide_id: Loops, prompt: p, " + twoChoices + "}"
	unit := func(fields string) string { return "title: C\nunits:\n  - {id: u1, title: One, " + fields + "}\n" }
	tests := []struct {
		name, file, content, severity, message string
	}{
		{"unknown guide", "items.yaml", "items: [{id: q1, guide_id: Loop, prompt: p, " + twoChoices + "}]", "error", "guide \"Loop\" doesn't exist"},
		{"question without an id", "items.yaml", "items: [{guide_id: Loops, prompt: p, " + twoChoices + "}]", "error", "question 1 has no id"},
		{"repeated question", "items.yaml", "items: [" + question + ", " + question + "]", "error", "\"q1\" appears more than once"},
		{"no items list", "items.yaml", "title: x\n", "error", "'items' list"},
		{"items with a repeated key", "items.yaml", "items: []\nitems: []\n", "error", "already defined"},

		{"questions after ---", "items.yaml", "---\nitems: [" + question + "]\n---\nitems: [" + question + "]\n", "error", "items.yaml: a second YAML document"},
		{"quiz after ---", "quizzes/a.yaml", "items: [" + question + "]\n---\nitems: [\n", "error", "quizzes/a.yaml: a second YAML document"},
		{"curriculum after ---", "curriculums/c.yaml", unit("") + "---\n" + unit(""), "error", "curriculums/c.yaml: a second YAML document"},
		{"one document with markers", "items.yaml", "# Questions\n---\nitems: [" + question + "]\n...\n", "", ""},

		{"empty question", "items.yaml", "items:\n  - " + question + "\n  -\n", "error", "entry on line 3 is empty"},
		{"empty quiz choice", "quizzes/a.yaml", "items: [{id: q1, prompt: p, choices: [{text: a, correct: true}, {text: b}, null]}]", "error", "entry on line 1 is empty"},
		{"empty unit", "curriculums/c.yaml", unit("") + "  -\n", "error", "entry on line 4 is empty"},

		{"quiz", "quizzes/unit/a.yaml", "related_guides: [Loops]\nitems: [" + question + "]", "", ""},
		{"quiz with an unknown guide", "quizzes/a.yaml", "related_guides: [Gone]\nitems: [" + question + "]", "error", "quizzes/a.yaml: related guide \"Gone\""},
		{"quiz without questions", "quizzes/a.yaml", "items: []\n", "error", "at least one question"},
		{"quiz with a repeated question", "quizzes/a.yaml", "items: [" + question + ", " + question + "]", "error", "more than once"},
		{"quiz question without an id", "quizzes/a.yaml", "items: [{prompt: p, " + twoChoices + "}]", "warning", "question 1 has no id"},
		{"Markdown in quizzes", "quizzes/Notes.md", "x", "error", "quizzes/Notes.md: move"},
		{"hidden notes", "quizzes/.notes/Notes.md", "x", "", ""},

		{"curriculum", "curriculums/c.yaml", unit("guides: [Loops, Arrays], done_criteria: [{id: c1, text: t}]"), "", ""},
		{"curriculum without a title", "curriculums/c.yaml", "units: [{id: u1, title: One}]\n", "error", "missing title"},
		{"curriculum without units", "curriculums/c.yaml", "title: C\n", "error", "at least one unit"},
		{"unit without an id", "curriculums/c.yaml", "title: C\nunits: [{title: One}]\n", "error", "unit 1: missing id"},
		{"repeated unit", "curriculums/c.yaml", "title: C\nunits: [{id: u, title: One}, {id: u, title: Two}]\n", "error", "unit 2: duplicate id"},
		{"criterion without an id", "curriculums/c.yaml", unit("done_criteria: [Can loop]"), "error", "criterion 1: missing id"},
		{"reading without a title", "curriculums/c.yaml", unit("readings: [{id: r1}]"), "error", "reading 1: missing title"},
		{"planned guide", "curriculums/c.yaml", unit("guides: [Lops]"), "warning", "guide \"Lops\" doesn't exist"},
		{"planned quiz", "curriculums/c.yaml", unit("quizzes: [{id: a}]"), "warning", "quiz \"a\" doesn't exist"},
		{"repeated guide", "curriculums/c.yaml", unit("guides: [Loops, Loops]"), "warning", "listed twice"},
		{"guide order", "curriculums/c.yaml", "title: C\nunits:\n  - {id: u1, title: One, guides: [Arrays]}\n  - {id: u2, title: Two, guides: [Loops]}\n",
			"warning", "\"Arrays\" in unit 1 needs \"Loops\", which comes later in unit 2"},
		{"triage priority", "curriculums/c.yaml", "resources: {triage: [{source: s, rows: [{priority: must, section: x}]}]}\n" + unit(""), "error", "priority \"must\""},
		{"missing project", "curriculums/c.yaml", unit("projects: [{id: p, title: P, path: projects/x}]"), "warning", "\"projects/x\" doesn't exist"},
		{"project outside the graph", "curriculums/c.yaml", unit("projects: [{id: p, title: P, path: ../x}]"), "warning", "can't be used"},
		{"missing material", "curriculums/c.yaml", unit("materials: [{path: .materials/x.pdf}]"), "error", "doesn't exist"},
		{"material outside its folder", "curriculums/c.yaml", unit("materials: [{path: Loops.md}]"), "error", "inside .materials/"},
		{"Markdown in curriculums", "curriculums/Notes.md", "x", "error", "curriculums/Notes.md: move"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			wantIssue(t, checkGraph(t, map[string]string{tt.file: tt.content}), tt.severity, tt.message)
		})
	}

	for _, threshold := range []string{"0", "-1", "80", ".nan"} {
		t.Run("mastery threshold "+threshold, func(t *testing.T) {
			res := checkGraph(t, map[string]string{
				"quizzes/a.yaml":     "items: [" + question + "]",
				"curriculums/c.yaml": unit("quizzes: [{id: a, mastery_threshold: " + threshold + "}]"),
			})
			wantIssue(t, res, "error", "mastery_threshold")
		})
	}
	for _, folder := range []string{"quizzes", "curriculums"} {
		t.Run("repeated ID in "+folder, func(t *testing.T) {
			content := "id: same\ntitle: T\nitems: [" + question + "]\nunits: [{id: u1, title: One}]\n"
			res := checkGraph(t, map[string]string{folder + "/a.yaml": content, folder + "/b.yaml": content})
			wantIssue(t, res, "error", folder+"/b.yaml: ")
		})
	}
}

func TestCheckReportsEveryBrokenFile(t *testing.T) {
	res := checkGraph(t, map[string]string{
		"items.yaml":         "items: [",
		"quizzes/a.yaml":     "items: [",
		"quizzes/b.yaml":     "items: []\n",
		"curriculums/c.yaml": "units: [",
	})
	if res.ErrorCount != 4 || res.Valid {
		t.Errorf("got %d errors, want 4: %+v", res.ErrorCount, res.Issues)
	}
}
