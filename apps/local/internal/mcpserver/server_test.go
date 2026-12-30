package mcpserver

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"runtime"
	"strings"
	"testing"

	"github.com/Carter907/quest/apps/local/internal/library"
	"github.com/Carter907/quest/packages/qst-core/plans"
	"github.com/Carter907/quest/packages/qst-core/workspace"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func write(t *testing.T, root string, files map[string]string) {
	t.Helper()
	for name, content := range files {
		path := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func guide(fields string, body string) string {
	return "---\nscope: concept\n" + fields + "\n---\n" + body
}

const manifest = "title: Calculus\ndescription: Limits first.\nscopes: [concept]\ntours:\n  - {name: Start, guides: [Limit]}\n"

// connect starts a server on a library in <root>/library, with learners in <root>/learners, and connects a client.
func connect(t *testing.T, root string, libraryPath string) *mcp.ClientSession {
	t.Helper()
	lib, err := library.Open(filepath.Join(root, libraryPath))
	if err != nil {
		t.Fatal(err)
	}
	serverSide, clientSide := mcp.NewInMemoryTransports()
	ctx := context.Background()
	if _, err := New(lib, filepath.Join(root, "learners"), "test").Connect(ctx, serverSide, nil); err != nil {
		t.Fatal(err)
	}
	session, err := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1"}, nil).Connect(ctx, clientSide, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = session.Close() })
	return session
}

// call runs a tool and decodes its result into out. It returns the error the client is shown, if any.
func call(t *testing.T, session *mcp.ClientSession, tool string, args map[string]any, out any) string {
	t.Helper()
	res, err := session.CallTool(context.Background(), &mcp.CallToolParams{Name: tool, Arguments: args})
	if err != nil {
		return err.Error()
	}
	text := ""
	for _, c := range res.Content {
		if tc, ok := c.(*mcp.TextContent); ok {
			text += tc.Text
		}
	}
	if res.IsError {
		return text
	}
	if out != nil {
		if err := json.Unmarshal([]byte(text), out); err != nil {
			t.Fatalf("%s returned %q: %v", tool, text, err)
		}
	}
	return ""
}

func wantError(t *testing.T, got string, want string) {
	t.Helper()
	if !strings.Contains(got, want) {
		t.Errorf("got error %q, want one with %q", got, want)
	}
}

func wantOK(t *testing.T, got string) {
	t.Helper()
	if got != "" {
		t.Fatalf("unexpected error %q", got)
	}
}

func TestToolHints(t *testing.T) {
	session := connect(t, t.TempDir(), ".")
	res, err := session.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Tools) != 25 {
		t.Errorf("got %d tools, want 25", len(res.Tools))
	}
	for _, tool := range res.Tools {
		writes := !regexp.MustCompile("^(read|list|get|check|preview)_").MatchString(tool.Name)
		if tool.Description == "" || tool.Annotations == nil || tool.Annotations.ReadOnlyHint == writes {
			t.Errorf("%s has the wrong hints: %+v", tool.Name, tool.Annotations)
		}
	}
}

func TestReadGraphs(t *testing.T) {
	root := t.TempDir()
	write(t, root, map[string]string{
		"library/calculus/manifest.yaml":           manifest,
		"library/calculus/Limit.md":                guide("prerequisites: []", "# Limit\n"),
		"library/calculus/unit/Derivative.md":      guide("prerequisites: [Limit]\ntags: [core]", "# Derivative\n\nText.\n"),
		"library/calculus/.plans/style-guide.md":   "Be brief.",
		"library/calculus/quizzes/a.yaml":          "title: A\nitems: [{type: essay, prompt: p}]\n",
		"library/calculus/curriculums/broken.yaml": "units: [",
		"library/broken/manifest.yaml":             "scopes: [",
		"library/shapes/manifest.yaml":             "format: 4\ntitle: Shapes\nsubjects: [Mathematics, Arts]\nscopes: [concept]\n",
		"library/notes/readme.md":                  "Not a graph.",
		"library/.hidden/manifest.yaml":            manifest,
	})
	session := connect(t, root, "library")

	var list listGraphsOutput
	wantOK(t, call(t, session, "list_graphs", nil, &list))
	if len(list.Graphs) != 3 || list.Graphs[0].Graph != "broken" || list.Graphs[0].Problem == "" ||
		!reflect.DeepEqual(list.Graphs[1], graphSummary{Graph: "calculus", Title: "Calculus", Description: "Limits first.", GuideCount: 2}) ||
		!reflect.DeepEqual(list.Graphs[2], graphSummary{Graph: "shapes", Title: "Shapes", Subjects: []string{"Mathematics", "Arts"}}) {
		t.Errorf("graphs = %+v", list.Graphs)
	}

	var g readGraphOutput
	wantOK(t, call(t, session, "read_graph", map[string]any{"graph": "calculus"}, &g))
	if g.StyleGuide != "Be brief." || len(g.Guides) != 2 || len(g.Tours) != 1 || g.ManifestRevision == "" ||
		!reflect.DeepEqual(g.Quizzes, []studyFile{{ID: "a", Title: "A"}}) {
		t.Errorf("graph = %+v", g)
	}
	for _, guide := range g.Guides {
		if tagged := reflect.DeepEqual(guide.Tags, []string{"core"}); tagged != (guide.ID == "Derivative") {
			t.Errorf("%s has tags %q", guide.ID, guide.Tags)
		}
	}
	// The broken curriculum is reported, and the rest is still there.
	if len(g.Problems) != 1 || !strings.Contains(g.Problems[0], "broken.yaml") {
		t.Errorf("problems = %q", g.Problems)
	}

	var guides readGuidesOutput
	wantOK(t, call(t, session, "read_guides", map[string]any{"graph": "calculus", "guides": []string{"Derivative", "Limit"}}, &guides))
	if len(guides.Guides) != 2 {
		t.Fatalf("guides = %+v", guides)
	}
	d := guides.Guides[0]
	if d.ID != "Derivative" || d.Folder != "unit" || d.Body != "# Derivative\n\nText." || d.Revision == "" ||
		!reflect.DeepEqual(d.Prerequisites, []string{"Limit"}) || !reflect.DeepEqual(d.Tags, []string{"core"}) {
		t.Errorf("guide = %+v", d)
	}
}

func TestGraphInFolder(t *testing.T) {
	root := t.TempDir()
	write(t, root, map[string]string{
		"library/Math/calculus/manifest.yaml": manifest,
		"library/Math/calculus/Limit.md":      guide("prerequisites: []", "# Limit\n"),
	})
	session := connect(t, root, "library")
	var list listGraphsOutput
	wantOK(t, call(t, session, "list_graphs", nil, &list))
	if len(list.Graphs) != 1 || list.Graphs[0].Graph != "Math/calculus" {
		t.Fatalf("graphs = %+v", list.Graphs)
	}
	var g readGraphOutput
	wantOK(t, call(t, session, "read_graph", map[string]any{"graph": "Math/calculus"}, &g))
	if g.Title != "Calculus" || len(g.Guides) != 1 {
		t.Errorf("graph = %+v", g)
	}
	wantOK(t, call(t, session, "save_plan", map[string]any{"graph": "Math/calculus", "plan": "course", "description": "d", "guides": []string{}, "text": "# Course"}, nil))
	if _, err := os.Stat(filepath.Join(root, "library", "Math", "calculus", ".plans", "course.md")); err != nil {
		t.Error(err)
	}
}

func TestOneGraphAsLibrary(t *testing.T) {
	root := t.TempDir()
	write(t, root, map[string]string{"calculus/manifest.yaml": manifest, "calculus/Limit.md": guide("prerequisites: []", "# Limit\n")})
	session := connect(t, root, "calculus")
	var g readGraphOutput
	if msg := call(t, session, "read_graph", map[string]any{"graph": "calculus"}, &g); msg != "" || g.Title != "Calculus" {
		t.Errorf("graph = %+v, error %q", g, msg)
	}
}

func TestLearnersAndStyles(t *testing.T) {
	root := t.TempDir()
	write(t, root, map[string]string{
		"library/calculus/manifest.yaml":   manifest,
		"library/.quest/styles/plain.md":   "Short sentences.",
		"library/.quest/styles/readme.txt": "Not a style.",
		"learners/sam.md":                  "\ufeff---\r\ndescription: New to proofs\r\n---\r\n## Goals\r\n\r\nPass.\r\n",
		"learners/broken.md":               "---\ndescription: x\n",
	})
	session := connect(t, root, "library")

	var learners listLearnersOutput
	wantOK(t, call(t, session, "list_learners", nil, &learners))
	if len(learners.Learners) != 2 || !strings.Contains(learners.Learners[0].Problem, "no closing") || learners.Learners[1].Description != "New to proofs" {
		t.Errorf("learners = %+v", learners.Learners)
	}
	var note struct{ Name, Description, Text, Revision string }
	wantOK(t, call(t, session, "read_learner", map[string]any{"learner": "sam"}, &note))
	if note.Name != "sam" || note.Text != "## Goals\n\nPass." || note.Revision == "" {
		t.Errorf("learner = %+v", note)
	}

	var styles listStylesOutput
	wantOK(t, call(t, session, "list_teaching_styles", nil, &styles))
	if len(styles.Styles) != 1 || styles.Styles[0].Name != "plain" {
		t.Errorf("styles = %+v", styles.Styles)
	}
	wantOK(t, call(t, session, "read_teaching_style", map[string]any{"style": "plain"}, &note))
	if note.Text != "Short sentences." {
		t.Errorf("style = %+v", note)
	}
}

func TestSaveLearnersAndStyles(t *testing.T) {
	for _, tt := range []struct{ kind, saveTool, readTool, listTool, file string }{
		{"learner", "save_learner", "read_learner", "list_learners", "learners/new one.md"},
		{"style", "save_teaching_style", "read_teaching_style", "list_teaching_styles", "library/.quest/styles/new one.md"},
	} {
		t.Run(tt.kind, func(t *testing.T) {
			root := t.TempDir()
			write(t, root, map[string]string{"library/calculus/manifest.yaml": manifest})
			session := connect(t, root, "library")
			save := func(text string, revision string) string {
				args := map[string]any{tt.kind: "new one", "description": "Short", "text": text}
				if revision != "" {
					args["revision"] = revision
				}
				return call(t, session, tt.saveTool, args, nil)
			}

			if msg := save("First", ""); msg != "" {
				t.Fatal(msg)
			}
			var first struct{ Name, Description, Text, Revision string }
			if msg := call(t, session, tt.readTool, map[string]any{tt.kind: "new one"}, &first); msg != "" || first.Text != "First" || first.Description != "Short" {
				t.Fatalf("read %+v, error %q", first, msg)
			}
			wantError(t, save("Again", ""), "already exists")
			if msg := save("Second", first.Revision); msg != "" {
				t.Fatal(msg)
			}
			wantError(t, save("Outdated", first.Revision), "changed after it was read")

			data, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(tt.file)))
			if err != nil || string(data) != "---\ndescription: Short\n---\n\nSecond\n" {
				t.Errorf("file = %q, %v", data, err)
			}
			if tt.kind == "learner" && runtime.GOOS != "windows" {
				info, err := os.Stat(filepath.Join(root, "learners"))
				if err != nil || info.Mode().Perm() != 0o700 {
					t.Errorf("other users can open the learners folder: %v, %v", info.Mode(), err)
				}
			}
		})
	}
}

func TestStylesFolderLinkedOutside(t *testing.T) {
	for _, link := range []string{".quest", ".quest/styles"} {
		t.Run(link, func(t *testing.T) {
			root := t.TempDir()
			write(t, root, map[string]string{"library/calculus/manifest.yaml": manifest, "outside/styles/secret.md": "secret"})
			target, path := filepath.Join(root, "outside"), filepath.Join(root, "library", filepath.FromSlash(link))
			if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := os.Symlink(target, path); err != nil {
				t.Skip("links aren't available:", err)
			}
			session := connect(t, root, "library")
			wantError(t, call(t, session, "list_teaching_styles", nil, nil), "outside the library")
			wantError(t, call(t, session, "read_teaching_style", map[string]any{"style": "secret"}, nil), "outside the library")
			wantError(t, call(t, session, "save_teaching_style", map[string]any{"style": "x", "description": "d", "text": "t"}, nil), "outside the library")
			if entries, err := os.ReadDir(filepath.Join(target, "styles")); err != nil || len(entries) != 1 {
				t.Errorf("a file was written outside: %v, %v", entries, err)
			}
		})
	}
}

func TestPlanApproval(t *testing.T) {
	root := t.TempDir()
	write(t, root, map[string]string{
		"library/calculus/manifest.yaml":         manifest,
		"library/calculus/.plans/style-guide.md": "Be brief.",
		"library/.quest/styles/plain.md":         "Short sentences.",
	})
	session := connect(t, root, "library")
	save := func(out *savedPlanOutput, change map[string]any) string {
		args := map[string]any{"graph": "calculus", "plan": "course", "description": "d", "style": "plain", "guides": []string{"Limit", "Slope"}, "text": "# Plan"}
		maps.Copy(args, change)
		return call(t, session, "save_plan", args, out)
	}
	approve := func(out *savedPlanOutput, revision string) string {
		return call(t, session, "approve_plan", map[string]any{"graph": "calculus", "plan": "course", "revision": revision}, out)
	}

	wantError(t, save(nil, map[string]any{"style": "gone"}), "not found")
	wantError(t, save(nil, map[string]any{"graph": "../calculus"}), "not found")
	wantError(t, save(nil, map[string]any{"plan": "style-guide"}), "can't be named")
	var draft, approved, grown savedPlanOutput
	wantOK(t, save(&draft, nil))
	if len(draft.Approved) != 0 || !reflect.DeepEqual(draft.NeedsApproval, []string{"Limit", "Slope"}) {
		t.Errorf("a new plan starts as %+v", draft)
	}
	wantOK(t, approve(&approved, draft.Revision))
	if len(approved.NeedsApproval) != 0 || len(approved.Approved) != 2 {
		t.Errorf("after approval: %+v", approved)
	}
	wantOK(t, save(&grown, map[string]any{"guides": []string{"Limit", "Slope", "Series"}, "revision": approved.Revision}))
	wantError(t, approve(nil, approved.Revision), "changed after it was read")

	var g readGraphOutput
	wantOK(t, call(t, session, "read_graph", map[string]any{"graph": "calculus"}, &g))
	want := []plans.Summary{{Name: "course", Description: "d", Style: "plain", NeedsApproval: []string{"Series"}}}
	if !reflect.DeepEqual(g.Plans, want) || g.StyleGuide != "Be brief." {
		t.Errorf("plans = %+v, style guide %q", g.Plans, g.StyleGuide)
	}
	var plan plans.Plan
	wantOK(t, call(t, session, "read_plan", map[string]any{"graph": "calculus", "plan": "course"}, &plan))
	if plan.Text != "# Plan" || plan.Revision != grown.Revision || len(plan.Guides) != 3 || len(plan.Approved) != 2 {
		t.Errorf("plan = %+v", plan)
	}
}

func TestPlansFolderLinkedOutside(t *testing.T) {
	root := t.TempDir()
	write(t, root, map[string]string{"library/calculus/manifest.yaml": manifest, "outside/secret.md": "secret"})
	if err := os.Symlink(filepath.Join(root, "outside"), filepath.Join(root, "library", "calculus", ".plans")); err != nil {
		t.Skip("links aren't available:", err)
	}
	session := connect(t, root, "library")
	wantError(t, call(t, session, "read_plan", map[string]any{"graph": "calculus", "plan": "secret"}, nil), "outside the graph")
	wantError(t, call(t, session, "save_plan", map[string]any{"graph": "calculus", "plan": "x", "description": "d", "guides": []string{}, "text": "t"}, nil), "outside the graph")
	if entries, err := os.ReadDir(filepath.Join(root, "outside")); err != nil || len(entries) != 1 {
		t.Errorf("a file was written outside: %v, %v", entries, err)
	}
}

func TestMissingFoldersAreEmpty(t *testing.T) {
	session := connect(t, t.TempDir(), ".")
	for tool, want := range map[string]string{"list_graphs": "graphs", "list_learners": "learners", "list_teaching_styles": "styles"} {
		var out map[string][]any
		if msg := call(t, session, tool, nil, &out); msg != "" || out[want] == nil || len(out[want]) != 0 {
			t.Errorf("%s returned %v, error %q", tool, out, msg)
		}
	}
}

func TestStaysInsideItsFolders(t *testing.T) {
	root := t.TempDir()
	write(t, root, map[string]string{
		"library/calculus/manifest.yaml":  manifest,
		"library/.quest/styles/plain.md":  "x",
		"outside/manifest.yaml":           manifest,
		"outside/secret.md":               "secret",
		"learners/sam.md":                 "private",
		"library/calculus/.plans/plan.md": "x",
		"library/shared.md":               "x",
	})
	if err := os.Symlink(filepath.Join(root, "outside"), filepath.Join(root, "library", "linked")); err != nil {
		t.Skip("links aren't available:", err)
	}
	for _, dir := range []string{"library/.quest/styles", "learners"} {
		if err := os.Symlink(filepath.Join(root, "outside", "secret.md"), filepath.Join(root, dir, "linked.md")); err != nil {
			t.Fatal(err)
		}
	}
	for _, name := range []string{"Linked.md", ".plans/style-guide.md"} {
		if err := os.Symlink(filepath.Join(root, "library", "shared.md"), filepath.Join(root, "library", "calculus", name)); err != nil {
			t.Fatal(err)
		}
	}
	session := connect(t, root, "library")
	// Links to elsewhere in the library work, except to read or change a file as if it were the graph's own.
	wantError(t, call(t, session, "read_guides", map[string]any{"graph": "calculus", "guides": []string{"Linked"}}, nil), "outside the graph")
	var g readGraphOutput
	if msg := call(t, session, "read_graph", map[string]any{"graph": "calculus"}, &g); msg != "" || g.StyleGuide != "" || len(g.Problems) != 1 {
		t.Errorf("read_graph followed a link: %+v, error %q", g, msg)
	}
	for _, name := range []string{"linked", "../outside", "..", ".", "", "calculus/../../outside", filepath.Join(root, "outside")} {
		wantError(t, call(t, session, "read_graph", map[string]any{"graph": name}, nil), "not found")
		wantError(t, call(t, session, "read_guides", map[string]any{"graph": name, "guides": []string{"secret"}}, nil), "not found")
	}
	for _, name := range []string{"linked", "../outside/secret", "../../../outside/secret", "", filepath.Join(root, "outside", "secret")} {
		wantError(t, call(t, session, "read_learner", map[string]any{"learner": name}, nil), "not found")
		wantError(t, call(t, session, "read_teaching_style", map[string]any{"style": name}, nil), "not found")
	}
}

func TestReadGuidesLimits(t *testing.T) {
	root := t.TempDir()
	write(t, root, map[string]string{"library/calculus/manifest.yaml": manifest, "library/calculus/Limit.md": guide("prerequisites: []", "x")})
	session := connect(t, root, "library")
	read := func(ids []string) string {
		return call(t, session, "read_guides", map[string]any{"graph": "calculus", "guides": ids}, nil)
	}
	wantError(t, read([]string{"Limit", "Gone", "limit"}), `not in graph "calculus": "Gone", "limit"`)
	wantError(t, read([]string{}), "1 to 5 guides")
	wantError(t, read(make([]string, 6)), "1 to 5 guides")
}

// TestInstructionExamples puts every example from the instructions in one graph, and checks it the way Quest does.
func TestInstructionExamples(t *testing.T) {
	session := connect(t, t.TempDir(), ".")
	text := make(map[string]string)
	for _, topic := range append([]string{""}, topics...) {
		var out instructionsOutput
		if msg := call(t, session, "get_authoring_instructions", map[string]any{"topic": topic}, &out); msg != "" || out.Text == "" {
			t.Fatalf("topic %q: %q", topic, msg)
		}
		text[topic] = out.Text
	}
	if text[""] != text["graphs"] {
		t.Error("graphs should be the default topic")
	}
	wantError(t, call(t, session, "get_authoring_instructions", map[string]any{"topic": "../server.go"}, nil), "unknown topic")

	blocks := func(topic string, language string, count int) []string {
		found := regexp.MustCompile("(?s)```"+language+"\n(.*?)```").FindAllStringSubmatch(text[topic], -1)
		if len(found) != count {
			t.Fatalf("%s has %d %s examples, want %d", topic, len(found), language, count)
		}
		out := make([]string, count)
		for i := range found {
			out[i] = found[i][1]
		}
		return out
	}
	graphYAML, practice := blocks("graphs", "yaml", 4), blocks("practice", "yaml", 3)
	derivative := blocks("graphs", "markdown", 1)[0] + "\n## Limits\n\nText.\n"
	lower := "---\nscope: %s\nprerequisites: []\n---\n# %s\n\n## Meaning\n\nText.\n"
	manifest := strings.NewReplacer("format: 1\n", "format: 4\n", "tours: []\n", strings.Join(graphYAML[1:], "")).Replace(graphYAML[0])
	root := t.TempDir()
	write(t, root, map[string]string{
		"manifest.yaml":           manifest,
		"Derivative.md":           derivative,
		"Limit.md":                fmt.Sprintf(lower, "definition", "Limit"),
		"Rate.md":                 fmt.Sprintf(lower, "definition", "Rate"),
		"Slope.md":                "---\nscope: description\nsub_guides: [{guide: Rate, segment: \"## Rate\"}]\n---\n# Slope\n\n## Rate\n\nText.\n",
		"items.yaml":              practice[0] + strings.TrimPrefix(practice[1], "items:\n"),
		"quizzes/drill.yaml":      practice[2],
		"curriculums/sprint.yaml": blocks("curriculums", "yaml", 1)[0],
	})
	res, err := workspace.Check(root)
	if err != nil {
		t.Fatal(err)
	}
	for _, issue := range res.Issues {
		t.Errorf("%s: %s", issue.Severity, issue.Message)
	}
}
