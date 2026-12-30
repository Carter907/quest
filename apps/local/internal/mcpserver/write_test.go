package mcpserver

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/plans"
	"github.com/Carter907/quest/packages/qst-core/practice"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type args = map[string]any

func essay(id string, guide string) args {
	return args{"id": id, "guide_id": guide, "segment": "## Meaning", "type": "essay", "prompt": "Why?", "solution": "Because."}
}

func choices(correct ...bool) []args {
	out := make([]args, len(correct))
	for i, c := range correct {
		out[i] = args{"text": strings.Repeat("x", i+1), "correct": c}
	}
	return out
}

// newGraph makes the graph demo with approval for the guides Limit, Slope and Derivative, and creates Limit.
func newGraph(t *testing.T) (session *mcp.ClientSession, dir string) {
	t.Helper()
	root := t.TempDir()
	write(t, root, map[string]string{"library/other/manifest.yaml": manifest})
	session = connect(t, root, "library")
	wantOK(t, call(t, session, "create_graph", args{"graph": "demo", "title": "Demo", "description": "d", "scopes": []string{"concept", "topic"}}, nil))
	var plan savedPlanOutput
	wantOK(t, call(t, session, "save_plan", args{"graph": "demo", "plan": "course", "description": "d", "guides": []string{"Limit", "Slope", "Derivative"}, "text": "x"}, &plan))
	wantOK(t, call(t, session, "approve_plan", args{"graph": "demo", "plan": "course", "revision": plan.Revision}, nil))
	wantOK(t, call(t, session, "save_guide", args{"graph": "demo", "guide": "Limit", "folder": "limits", "scope": "concept", "tags": []string{"core"}, "body": "# Limit\n\n## Meaning\n\nText."}, nil))
	return session, filepath.Join(root, "library", "demo")
}

func readFile(t *testing.T, parts ...string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(parts...))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

// TestBuildGraph writes one of everything, and expects a graph without problems.
func TestBuildGraph(t *testing.T) {
	session, dir := newGraph(t)
	do := func(tool string, in args, out any) {
		t.Helper()
		in["graph"] = "demo"
		wantOK(t, call(t, session, tool, in, out))
	}
	var guide savedGuideOutput
	do("save_guide", args{"guide": "Derivative", "scope": "topic", "body": "# Derivative\n\n## Limits\n\nText.",
		"sub_guides": []args{{"guide": "Limit", "segment": "## Limits"}}}, &guide)
	if len(guide.Problems) != 0 {
		t.Errorf("problems = %q", guide.Problems)
	}
	var g readGraphOutput
	do("read_graph", args{}, &g)
	do("update_graph", args{"manifest_revision": g.ManifestRevision, "tours": []args{{"name": "Start", "guides": []string{"Limit", "Derivative"}}}}, nil)
	do("save_questions", args{"questions": []args{{"question": essay("q1", "Limit")}, {"question": args{
		"id": "q2", "guide_id": "Limit", "segment": "ALL", "type": "multiple_choice", "prompt": "Which?", "choices": choices(true, false)}}}}, nil)
	do("save_quiz", args{"quiz": "drill", "folder": "unit 1", "content": args{"title": "Drill", "related_guides": []string{"Limit"}, "questions": []args{
		{"id": "d1", "type": "essay", "prompt": "Why?", "solution": "Because."}}}}, nil)
	do("save_curriculum", args{"content": args{"id": "sprint", "title": "Sprint", "units": []args{{"id": "u1", "title": "One",
		"guides": []args{{"id": "Limit"}}, "quizzes": []args{{"id": "drill", "mastery_threshold": 0.9}}, "done_criteria": []args{{"id": "c1", "text": "Can explain"}}}}}}, nil)

	var check checkGraphOutput
	do("check_graph", args{}, &check)
	if len(check.Errors) != 0 || len(check.Warnings) != 0 {
		t.Errorf("check = %+v", check)
	}
	do("read_graph", args{}, &g)
	if len(g.Guides) != 2 || g.Guides[0].QuestionCount+g.Guides[1].QuestionCount != 2 || len(g.Tours) != 1 ||
		len(g.Quizzes) != 1 || len(g.Curriculums) != 1 || g.Title != "Demo" || !g.RequireSubguides {
		t.Errorf("graph = %+v", g)
	}
	if text := readFile(t, dir, "limits", "Limit.md"); !strings.HasPrefix(text, "---\nscope: concept\n") {
		t.Errorf("guide file = %q", text)
	}
}

func TestNewGuidesNeedApproval(t *testing.T) {
	session, dir := newGraph(t)
	save := func(name string, folder string) string {
		return call(t, session, "save_guide", args{"graph": "demo", "guide": name, "folder": folder, "scope": "concept", "body": "# X"}, nil)
	}
	wantError(t, save("Series", ""), "not in an approved plan")
	wantError(t, save("../Slope", ""), "outside the graph")
	wantError(t, save("Slope", "../other"), "outside the graph")
	wantError(t, save("Slope", "quizzes"), "cannot store guides")
	wantError(t, save("Limit", ""), "already exists")
	wantError(t, call(t, session, "save_guide", args{"graph": "demo", "guide": "Slope", "scope": "concept"}, nil), "needs a scope and a body")
	// A graph without a plan can still be edited, but not extended.
	wantError(t, call(t, session, "save_guide", args{"graph": "other", "guide": "Slope", "scope": "concept", "body": "x"}, nil), "not in an approved plan")
	wantOK(t, save("Slope", "limits"))
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 3 { // .plans, limits and manifest.yaml
		t.Errorf("files = %v, %v", entries, err)
	}
}

func TestEditGuide(t *testing.T) {
	session, dir := newGraph(t)
	var read readGuidesOutput
	wantOK(t, call(t, session, "read_guides", args{"graph": "demo", "guides": []string{"Limit"}}, &read))
	old := read.Guides[0].Revision
	edit := func(change args, out any) string {
		in := args{"graph": "demo", "guide": "Limit", "revision": old}
		for k, v := range change {
			in[k] = v
		}
		return call(t, session, "save_guide", in, out)
	}
	wantError(t, edit(args{"folder": "elsewhere"}, nil), "can't move")
	wantError(t, edit(args{"body": " "}, nil), "can't be empty")
	wantError(t, edit(args{"guide": "Slope"}, nil), "not found")

	// Only the body changes, and the result says what is wrong now.
	wantOK(t, call(t, session, "save_questions", args{"graph": "demo", "questions": []args{{"question": essay("q1", "Limit")}}}, nil))
	var saved savedGuideOutput
	wantOK(t, edit(args{"body": "# Limit\n\nNew."}, &saved))
	if len(saved.Problems) != 1 || !strings.Contains(saved.Problems[0], `"## Meaning" not found`) && !strings.Contains(saved.Problems[0], "## Meaning") {
		t.Errorf("problems = %q", saved.Problems)
	}
	wantError(t, edit(args{"body": "# Outdated"}, nil), "changed after it was read")
	if got := readFile(t, dir, "limits", "Limit.md"); got != "---\nscope: concept\nprerequisites: []\ntags:\n  - core\n---\n# Limit\n\nNew.\n" {
		t.Errorf("file = %q", got)
	}
}

func TestUpdateGraph(t *testing.T) {
	session, dir := newGraph(t)
	write(t, dir, map[string]string{"manifest.yaml": "format: 2\ntitle: Demo\ndescription: d\nauthors: [Ada]\nlicense: CC0-1.0\nscopes: [concept, topic]\ntours: []\n"})
	var g readGraphOutput
	wantOK(t, call(t, session, "read_graph", args{"graph": "demo"}, &g))
	update := func(change args) string {
		change["graph"], change["manifest_revision"] = "demo", g.ManifestRevision
		return call(t, session, "update_graph", change, nil)
	}
	wantError(t, update(args{"tours": []args{{"name": "Start", "guides": []string{"Gone"}}}}), "Gone")
	wantError(t, update(args{"scopes": []string{"topic"}}), "nothing was saved")
	wantOK(t, update(args{"title": "New"}))
	wantError(t, update(args{"title": "Outdated"}), "changed after it was read")
	wantOK(t, call(t, session, "read_graph", args{"graph": "demo"}, &g))
	if g.Title != "New" || g.Description != "d" || !reflect.DeepEqual(g.Authors, []string{"Ada"}) || g.License != "CC0-1.0" || len(g.Scopes) != 2 {
		t.Errorf("graph = %+v", g)
	}
}

func TestUpdateGraphSources(t *testing.T) {
	session, _ := newGraph(t)
	read := func() (g readGraphOutput) {
		t.Helper()
		wantOK(t, call(t, session, "read_graph", args{"graph": "demo"}, &g))
		return g
	}
	update := func(change args) string {
		change["graph"], change["manifest_revision"] = "demo", read().ManifestRevision
		return call(t, session, "update_graph", change, nil)
	}
	want := []graph.SourceDTO{{Title: "Book", By: "Ada", Note: "Sets the order."}, {Title: "Notes", URL: "https://example.com"}}

	wantOK(t, update(args{"sources": want}))
	if got := read().Sources; !reflect.DeepEqual(got, want) {
		t.Errorf("sources = %+v, want %+v", got, want)
	}
	wantError(t, update(args{"sources": []args{{"title": "Book", "url": ".materials/book.pdf"}}}), "must start with http")
	wantError(t, update(args{"sources": []args{{"title": "Book", "path": ".materials/book.pdf"}}}), "path")
	wantOK(t, update(args{"title": "New"}))
	if got := read().Sources; !reflect.DeepEqual(got, want) {
		t.Errorf("sources after another edit = %+v, want %+v", got, want)
	}
	wantOK(t, update(args{"sources": []args{}}))
	if got := read().Sources; len(got) != 0 {
		t.Errorf("sources after clearing = %+v", got)
	}
}

func TestUpdateGraphSubjects(t *testing.T) {
	session, dir := newGraph(t)
	read := func() (g readGraphOutput) {
		t.Helper()
		wantOK(t, call(t, session, "read_graph", args{"graph": "demo"}, &g))
		return g
	}
	update := func(change args) string {
		change["graph"], change["manifest_revision"] = "demo", read().ManifestRevision
		return call(t, session, "update_graph", change, nil)
	}
	want := []string{"Mathematics", "Data and AI"}

	wantOK(t, update(args{"subjects": want}))
	if got := read().Subjects; !reflect.DeepEqual(got, want) {
		t.Errorf("subjects = %q, want %q", got, want)
	}
	if file := readFile(t, dir, "manifest.yaml"); !strings.Contains(file, "format: 4") {
		t.Errorf("manifest = %q", file)
	}
	wantError(t, update(args{"subjects": []string{"A", "B", "C", "D"}}), "up to 3")
	wantError(t, update(args{"subjects": []string{"Law", "law"}}), "Duplicate subject")
	wantOK(t, update(args{"title": "New"}))
	if got := read().Subjects; !reflect.DeepEqual(got, want) {
		t.Errorf("subjects after another edit = %q, want %q", got, want)
	}
	wantOK(t, update(args{"subjects": []string{}}))
	if got := read().Subjects; len(got) != 0 {
		t.Errorf("subjects after clearing = %q", got)
	}
}

func TestCreateGraphRefusals(t *testing.T) {
	root := t.TempDir()
	write(t, root, map[string]string{"library/calculus/manifest.yaml": manifest})
	create := func(session *mcp.ClientSession, name string) string {
		return call(t, session, "create_graph", args{"graph": name, "title": "T", "description": "d"}, nil)
	}
	session := connect(t, root, "library")
	wantError(t, create(session, "calculus"), "already exists")
	wantError(t, create(session, "Calculus"), "already exists")
	for _, name := range []string{"../outside", ".hidden", "", "a/b"} {
		wantError(t, create(session, name), "Invalid workspace folder name")
	}
	wantError(t, create(connect(t, root, "library/calculus"), "x"), "single graph")
}

func TestQuestionEdits(t *testing.T) {
	session, dir := newGraph(t)
	save := func(questions ...args) string {
		return call(t, session, "save_questions", args{"graph": "demo", "questions": questions}, nil)
	}
	change := func(field string, value any) args {
		q := essay("q9", "Limit")
		q[field] = value
		return args{"question": q}
	}
	for _, tt := range []struct {
		question args
		want     string
	}{
		{change("id", " "), "no id"},
		{change("guide_id", "Gone"), "doesn't exist"},
		{change("segment", "## Gone"), "not found"},
		{change("scope", "topic"), "differs from its guide's scope"},
		{change("prompt", ""), "prompt cannot be empty"},
		{change("answer", "x"), "answer"}, // an unknown field, such as a misspelled one
		{args{"question": args{"id": "q9", "guide_id": "Limit", "type": "multiple_choice", "prompt": "p", "choices": choices(true, true)}}, "only one is allowed"},
	} {
		// The good question isn't saved either.
		wantError(t, save(args{"question": essay("q1", "Limit")}, tt.question), tt.want)
	}
	if _, err := os.Stat(filepath.Join(dir, "items.yaml")); !os.IsNotExist(err) {
		t.Errorf("items.yaml was written: %v", err)
	}

	wantOK(t, save(args{"question": essay("q1", "Limit")}, args{"question": essay("q2", "Limit")}))
	wantError(t, save(args{"question": essay("q1", "Limit")}), "already exists")
	var read questionsOutput
	wantOK(t, call(t, session, "read_questions", args{"graph": "demo", "guide": "Limit"}, &read))
	if len(read.Questions) != 2 {
		t.Fatalf("questions = %+v", read)
	}
	edited := essay("q1", "Limit")
	edited["prompt"] = "New?"
	revision := read.Questions[0].Revision
	var saved savedQuestionsOutput
	wantOK(t, call(t, session, "save_questions", args{"graph": "demo", "questions": []args{{"question": edited, "revision": revision}}}, &saved))
	wantError(t, save(args{"question": edited, "revision": revision}), "changed after it was read")
	created := read.Questions[0].Question.CreatedAt
	wantOK(t, call(t, session, "read_questions", args{"graph": "demo", "guide": "Limit"}, &read))
	q := read.Questions[0]
	if q.Question.Prompt != "New?" || q.Question.CreatedAt != created || q.Revision != saved.Revisions["q1"] {
		t.Errorf("question = %+v, saved %+v", q, saved)
	}
}

func TestQuizAndCurriculumEdits(t *testing.T) {
	session, dir := newGraph(t)
	// Written by hand, with IDs left out. Progress is saved under the ones that Quest fills in.
	write(t, dir, map[string]string{
		"quizzes/unit/old.yaml":  "title: Old\nitems:\n  - {type: essay, prompt: One, solution: s}\n",
		"curriculums/course.yml": "title: Course\nunits:\n  - id: u1\n    title: One\n    guides: [Limit]\n    quizzes: [unit/old]\n    readings: [{title: Notes}]\n    done_criteria: [Can explain]\nsignoff_checklist: [Done]\n",
	})

	var q readQuizOutput
	wantOK(t, call(t, session, "read_quiz", args{"graph": "demo", "quiz": "unit/old"}, &q))
	saveQuiz := func(content any) string {
		return call(t, session, "save_quiz", args{"graph": "demo", "quiz": "unit/old", "revision": q.Revision, "content": content}, nil)
	}
	wantError(t, saveQuiz(args{"title": "Old", "questions": []args{}}), "at least one question")
	wantError(t, saveQuiz(args{"title": "Old", "related_guides": []string{"Gone"}, "questions": q.Content.Questions}), `"Gone" doesn't exist`)
	q.Content.Title = "New"
	wantOK(t, saveQuiz(q.Content))
	wantError(t, saveQuiz(q.Content), "changed after it was read")
	if text := readFile(t, dir, "quizzes", "unit", "old.yaml"); !strings.Contains(text, "title: New") || !strings.Contains(text, "id: unit/old__1") {
		t.Errorf("quiz = %s", text)
	}

	var c readCurriculumOutput
	wantOK(t, call(t, session, "read_curriculum", args{"graph": "demo", "curriculum": "course"}, &c))
	unit := c.Content.Units[0]
	if unit.Readings[0].ID != "reading_1" || unit.DoneCriteria[0].ID != "item_1" || c.Content.SignoffChecklist[0].ID != "item_1" || unit.Quizzes[0].MasteryThreshold != 0.8 {
		t.Errorf("filled in = %+v", c.Content)
	}
	saveCurriculum := func() string {
		return call(t, session, "save_curriculum", args{"graph": "demo", "revision": c.Revision, "content": c.Content}, nil)
	}
	c.Content.Units[0].Readings[0].Title = ""
	wantError(t, saveCurriculum(), "missing title")
	c.Content.Units[0].Readings[0].Title = "Notes"
	c.Content.Timeline = "2 weeks"
	wantOK(t, saveCurriculum())
	wantError(t, saveCurriculum(), "changed after it was read")
	if text := readFile(t, dir, "curriculums", "course.yml"); !strings.Contains(text, "timeline: 2 weeks") {
		t.Errorf("curriculum = %s", text)
	}
	wantError(t, call(t, session, "save_curriculum", args{"graph": "demo", "content": args{"id": "x", "title": "X", "units": []args{{"title": "One"}}}}, nil), "missing id")
	wantError(t, call(t, session, "save_curriculum", args{"graph": "demo", "content": args{"id": "../x", "title": "X", "units": []args{{"id": "u", "title": "One"}}}}, nil), "invalid filename")
}

// Materials are private files, so a copy of the graph from someone else doesn't have them.
func TestEditCurriculumWithoutItsMaterials(t *testing.T) {
	session, dir := newGraph(t)
	write(t, dir, map[string]string{"curriculums/course.yaml": "title: Course\nunits:\n  - id: u1\n    title: One\n    materials: [{title: Notes, path: .materials/notes.pdf}]\n"})
	var c readCurriculumOutput
	wantOK(t, call(t, session, "read_curriculum", args{"graph": "demo", "curriculum": "course"}, &c))
	save := func(out any) string {
		return call(t, session, "save_curriculum", args{"graph": "demo", "revision": c.Revision, "content": c.Content}, out)
	}
	materials := c.Content.Units[0].Materials
	c.Content.Units[0].Materials = append(materials, curriculum.MaterialInputDTO{Title: "New", Path: ".materials/new.pdf"})
	wantError(t, save(nil), `material ".materials/new.pdf"`)
	c.Content.Units[0].Materials = materials
	var saved savedFileOutput
	wantOK(t, save(&saved))
	if len(saved.Warnings) != 1 || !strings.Contains(saved.Warnings[0], "notes.pdf") {
		t.Errorf("warnings = %q", saved.Warnings)
	}
}

func TestWritesDoNotTouchProgress(t *testing.T) {
	session, dir := newGraph(t)
	if err := practice.RecordAttempt(dir, "q1", "Limit", true); err != nil {
		t.Fatal(err)
	}
	before := readFile(t, dir, ".practice_history.json")
	wantOK(t, call(t, session, "save_questions", args{"graph": "demo", "questions": []args{{"question": essay("q1", "Limit")}}}, nil))
	if readFile(t, dir, ".practice_history.json") != before {
		t.Error("progress changed")
	}
}

func TestWritesDoNotFollowLinks(t *testing.T) {
	session, dir := newGraph(t)
	outside := filepath.Join(dir, "..", "shared") // a graph with links that leave the library can't be opened at all
	write(t, outside, map[string]string{"items.yaml": "items: []\n", "Slope.md": "---\nscope: concept\n---\nsecret", "manifest.yaml": manifest})
	link := func(target string, name string) {
		t.Helper()
		if err := os.Symlink(filepath.Join(outside, target), filepath.Join(dir, name)); err != nil {
			t.Skip("links aren't available:", err)
		}
	}
	link("items.yaml", "items.yaml")
	link("", "quizzes")
	link("", "curriculums")
	link("", "linked")
	link("Slope.md", "Slope.md")
	link("Gone.md", "limits/Derivative.md")

	question := args{"id": "d1", "type": "essay", "prompt": "Why?", "solution": "s"}
	for tool, in := range map[string]args{
		"save_questions":  {"questions": []args{{"question": essay("q1", "Limit")}}},
		"read_questions":  {"guide": "Limit"},
		"save_quiz":       {"quiz": "x", "content": args{"title": "X", "questions": []args{question}}},
		"save_curriculum": {"content": args{"id": "x", "title": "X", "units": []args{{"id": "u", "title": "One"}}}},
	} {
		in["graph"] = "demo"
		wantError(t, call(t, session, tool, in, nil), "outside the graph")
	}
	guide := func(name string, folder string, revision string) string {
		return call(t, session, "save_guide", args{"graph": "demo", "guide": name, "folder": folder, "scope": "concept", "body": "x", "revision": revision}, nil)
	}
	wantError(t, guide("Slope", "", "abc"), "outside the graph")
	wantError(t, guide("Derivative", "linked", ""), "outside the graph")
	if msg := guide("Derivative", "limits", ""); msg == "" {
		t.Error("a new guide was written through a link")
	}
	entries, err := os.ReadDir(outside)
	if err != nil || len(entries) != 3 || readFile(t, outside, "items.yaml") != "items: []\n" || !strings.HasSuffix(readFile(t, outside, "Slope.md"), "secret") {
		t.Errorf("files outside the graph changed: %v, %v", entries, err)
	}
}

func TestRenameAndDelete(t *testing.T) {
	session, dir := newGraph(t)
	wantOK(t, call(t, session, "save_questions", args{"graph": "demo", "questions": []args{{"question": essay("q1", "Limit")}}}, nil))
	rename := func(token string) args {
		in := args{"graph": "demo", "action": "rename", "kind": "guide", "names": []string{"Limit"}, "new_name": "Limits"}
		if token != "" {
			in["token"] = token
		}
		return in
	}
	var preview, done changeOutput
	wantError(t, call(t, session, "confirm_change", rename("guess"), nil), "Call preview_change again")
	wantOK(t, call(t, session, "preview_change", rename(""), &preview))
	if want := []string{"rename limits/Limit.md to limits/Limits.md", "change .plans/course.md", "change items.yaml"}; !reflect.DeepEqual(preview.Files, want) {
		t.Errorf("files = %q", preview.Files)
	}
	readFile(t, dir, "limits", "Limit.md")

	// An edit in between cancels it.
	edited := essay("q2", "Limit")
	wantOK(t, call(t, session, "save_questions", args{"graph": "demo", "questions": []args{{"question": edited}}}, nil))
	wantError(t, call(t, session, "confirm_change", rename(preview.Token), nil), "Call preview_change again")
	wantOK(t, call(t, session, "preview_change", rename(""), &preview))
	wantOK(t, call(t, session, "confirm_change", rename(preview.Token), &done))
	if done.Token != "" || !reflect.DeepEqual(done.Files, preview.Files) {
		t.Errorf("done = %+v", done)
	}
	readFile(t, dir, "limits", "Limits.md")
	var plan plans.Plan
	wantOK(t, call(t, session, "read_plan", args{"graph": "demo", "plan": "course"}, &plan))
	if len(plan.NeedsApproval) != 0 || plan.Guides[0] != "Limits" {
		t.Errorf("plan = %+v", plan)
	}

	wantError(t, call(t, session, "preview_change", args{"graph": "../demo", "action": "delete", "kind": "guide", "names": []string{"Limits"}}, nil), "graph")
	wantError(t, call(t, session, "confirm_change", args{"graph": "demo", "action": "delete", "kind": "guide", "names": []string{"Limits"}}, nil), "token")
}
