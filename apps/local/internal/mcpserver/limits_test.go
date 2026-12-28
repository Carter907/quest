package mcpserver

import (
	"context"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// useEveryTool calls every tool on the graph demo from writeDemo, and returns all they said and the errors by tool.
func useEveryTool(t *testing.T, session *mcp.ClientSession) (said string, failed map[string]string) {
	t.Helper()
	failed = make(map[string]string)
	used := make(map[string]bool)
	do := func(tool string, in args) map[string]any {
		t.Helper()
		used[tool] = true
		var out map[string]any
		res, err := session.CallTool(context.Background(), &mcp.CallToolParams{Name: tool, Arguments: in})
		if err != nil {
			t.Fatalf("%s: %v", tool, err)
		}
		text := res.Content[0].(*mcp.TextContent).Text
		said += tool + ": " + text + "\n"
		if res.IsError {
			failed[tool] = text
		} else {
			out, _ = res.StructuredContent.(map[string]any)
		}
		return out
	}
	revision := func(out map[string]any, key string) string {
		if s, ok := out[key].(string); ok {
			return s
		}
		return "unknown"
	}

	for _, tool := range []string{"list_graphs", "list_learners", "list_teaching_styles", "get_authoring_instructions"} {
		do(tool, args{})
	}
	do("save_learner", args{"learner": "sam", "description": "d", "text": "t"})
	do("read_learner", args{"learner": "sam"})
	do("save_teaching_style", args{"style": "plain", "description": "d", "text": "t"})
	do("read_teaching_style", args{"style": "plain"})
	do("create_graph", args{"graph": "new", "title": "New", "description": "d"})

	do("check_graph", args{"graph": "demo"})
	do("read_guides", args{"graph": "demo", "guides": []string{"Limit"}})
	do("read_questions", args{"graph": "demo", "guide": "Limit"})
	do("read_quiz", args{"graph": "demo", "quiz": "drill"})
	do("read_curriculum", args{"graph": "demo", "curriculum": "course"})
	do("read_plan", args{"graph": "demo", "plan": "first"})
	plan := do("save_plan", args{"graph": "demo", "plan": "second", "description": "d", "guides": []string{"Slope"}, "text": "t"})
	do("approve_plan", args{"graph": "demo", "plan": "second", "revision": revision(plan, "revision")})
	do("save_guide", args{"graph": "demo", "guide": "Slope", "scope": "concept", "body": "# Slope\n\n## Meaning\n\nText."})
	do("save_questions", args{"graph": "demo", "questions": []args{{"question": essay("q2", "Slope")}}})
	do("save_quiz", args{"graph": "demo", "quiz": "more", "content": args{"title": "More", "questions": []args{{"id": "m1", "type": "essay", "prompt": "Why?", "solution": "s"}}}})
	do("save_curriculum", args{"graph": "demo", "content": args{"id": "next", "title": "Next", "units": []args{{"id": "u", "title": "One"}}}})
	g := do("read_graph", args{"graph": "demo"})
	do("update_graph", args{"graph": "demo", "manifest_revision": revision(g, "manifest_revision"), "title": "Renamed"})
	change := args{"graph": "demo", "action": "rename", "kind": "guide", "names": []string{"Limit"}, "new_name": "Limits"}
	preview := do("preview_change", change)
	change["token"] = revision(preview, "token")
	do("confirm_change", change)

	tools, err := session.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, tool := range tools.Tools {
		if !used[tool.Name] {
			t.Errorf("add %s to useEveryTool, so that these tests cover it", tool.Name)
		}
	}
	return said, failed
}

var demoFiles = map[string]string{
	"manifest.yaml":           "title: Demo\nscopes: [concept]\ntours: []\n",
	"Limit.md":                "---\nscope: concept\nprerequisites: []\n---\n# Limit\n\n## Meaning\n\nText.\n",
	"items.yaml":              "items:\n  - {id: q1, guide_id: Limit, type: essay, prompt: Why, solution: s}\n",
	"quizzes/drill.yaml":      "title: Drill\nitems:\n  - {id: d1, type: essay, prompt: Why, solution: s}\n",
	"curriculums/course.yaml": "title: Course\nunits:\n  - {id: u, title: One, guides: [Limit]}\n",
	".plans/first.md":         "---\ndescription: d\n---\nText\n",
	".practice_history.json":  `{"records": {}}`,
}

// writeDemo makes a library in a Git repository, next to files that nothing may touch.
func writeDemo(t *testing.T) (root string, demo string) {
	t.Helper()
	root = t.TempDir()
	for name, content := range demoFiles {
		write(t, root, map[string]string{"library/demo/" + name: content})
	}
	write(t, root, map[string]string{
		"library/.git/HEAD":  "ref: refs/heads/main\n",
		"library/.git/index": "index",
		"library/README.md":  "about",
		"other/notes.md":     "mine",
	})
	return root, filepath.Join(root, "library", "demo")
}

func snapshot(t *testing.T, root string) map[string]string {
	t.Helper()
	files := make(map[string]string)
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		name, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		if entry.Type()&fs.ModeSymlink != 0 {
			files[filepath.ToSlash(name)] = "link"
			return nil
		}
		data, err := os.ReadFile(path)
		files[filepath.ToSlash(name)] = string(data)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return files
}

// TestTouchesOnlyItsFolders uses every tool, and lists each file that was created, changed or deleted.
func TestTouchesOnlyItsFolders(t *testing.T) {
	root, _ := writeDemo(t)
	temp := t.TempDir()
	t.Setenv("TMPDIR", temp)
	t.Setenv("TMP", temp) // for Windows
	before := snapshot(t, root)
	if _, failed := useEveryTool(t, connect(t, root, "library")); len(failed) > 0 {
		t.Fatalf("every tool should work here: %v", failed)
	}
	after := snapshot(t, root)

	var touched []string
	for name := range after {
		if old, ok := before[name]; !ok || old != after[name] {
			touched = append(touched, name)
		}
	}
	for name := range before {
		if _, ok := after[name]; !ok {
			touched = append(touched, name)
		}
	}
	slices.Sort(touched)
	want := []string{
		"learners/sam.md",
		"library/.quest/styles/plain.md",
		"library/demo/.plans/second.md",
		"library/demo/Limit.md",
		"library/demo/Limits.md",
		"library/demo/Slope.md",
		"library/demo/curriculums/course.yaml",
		"library/demo/curriculums/next.yaml",
		"library/demo/items.yaml",
		"library/demo/manifest.yaml",
		"library/demo/quizzes/more.yaml",
		"library/new/manifest.yaml",
	}
	if !slices.Equal(touched, want) {
		t.Errorf("touched %q, want %q", touched, want)
	}
	if left := snapshot(t, temp); len(left) > 0 {
		t.Errorf("left temporary files: %q", slices.Collect(maps.Keys(left)))
	}
}

// TestNoToolFollowsLinks replaces one part of a graph at a time with a link to a file or folder outside the library.
// No tool may repeat what is there, even in an error, or change it.
func TestNoToolFollowsLinks(t *testing.T) {
	const secret = "SECRET"
	broken := "title: [" + secret + "\n  " + secret + ": {"
	for _, tt := range []struct{ name, target string }{
		{"manifest.yaml", "title: " + secret + "\nscopes: [concept]\n"},
		{"manifest.yaml", "title: x\nscopes: " + secret + "\n"},
		{"Limit.md", "---\nscope: concept\nprerequisites: [" + secret + "]\n---\n" + secret},
		{"Extra.md", "---\nscope: " + secret + "\n---\n" + secret},
		{"Extra.md", "---\nprerequisites: " + secret + "\n---\n"},
		{"items.yaml", "items:\n  - {id: " + secret + ", guide_id: Limit, type: essay, prompt: " + secret + "}\n"},
		{"items.yaml", "items: " + secret + "\n"},
		{"items.yaml", broken},
		{"quizzes/drill.yaml", "title: " + secret + "\nitems:\n  - {id: d1, type: essay, prompt: " + secret + "}\n"},
		{"quizzes/extra.yaml", "items: " + secret + "\n"},
		{"curriculums/course.yaml", "title: " + secret + "\nunits: []\n"},
		{"curriculums/extra.yml", "units: " + secret + "\n"},
		{".plans/first.md", "---\ndescription: " + secret + "\n---\n" + secret},
		{".plans/style-guide.md", secret},
		{".practice_history.json", `{"records": {"` + secret + `": {}}}`},
		{".practice_history.json", secret},
		{"quizzes", ""},
		{"curriculums", ""},
		{".plans", ""},
	} {
		t.Run(tt.name, func(t *testing.T) {
			root, demo := writeDemo(t)
			write(t, root, map[string]string{
				"outside/file": tt.target, "outside/folder/" + secret + ".yaml": "title: " + secret, "outside/folder/" + secret + ".md": secret,
			})
			target := filepath.Join(root, "outside", "file")
			if tt.target == "" {
				target = filepath.Join(root, "outside", "folder")
			}
			path := filepath.Join(demo, filepath.FromSlash(tt.name))
			if err := os.RemoveAll(path); err != nil {
				t.Fatal(err)
			}
			if err := os.Symlink(target, path); err != nil {
				t.Skip("links aren't available:", err)
			}
			before := snapshot(t, filepath.Join(root, "outside"))
			said, failed := useEveryTool(t, connect(t, root, "library"))
			if tt.target != "" { // a linked folder isn't followed, so the graph still opens
				for _, tool := range []string{"read_graph", "check_graph", "save_guide", "preview_change", "confirm_change"} {
					wantError(t, failed[tool], "outside the library")
				}
			}
			for line := range strings.Lines(said) {
				if strings.Contains(line, secret) {
					t.Errorf("a tool read the file outside: %.200s", line)
				}
			}
			if after := snapshot(t, filepath.Join(root, "outside")); !maps.Equal(before, after) {
				t.Errorf("files outside changed: %v", after)
			}
		})
	}
}

// A graph with a bad link is reported, and doesn't hide the others.
func TestGraphWithOutsideLink(t *testing.T) {
	root, demo := writeDemo(t)
	write(t, root, map[string]string{"library/good/manifest.yaml": demoFiles["manifest.yaml"], "outside/a.md": "x", "library/demo/images/a.txt": "x"})
	link := func(target string, name string) {
		t.Helper()
		if err := os.Symlink(target, filepath.Join(demo, name)); err != nil {
			t.Skip("links aren't available:", err)
		}
	}
	// Tools don't open these, so they do no harm.
	link(filepath.Join(root, "outside"), ".materials")
	link(filepath.Join(root, "outside"), "pictures")
	link(filepath.Join(root, "gone.md"), "Broken.md")
	session := connect(t, root, "library")
	wantOK(t, call(t, session, "read_graph", args{"graph": "demo"}, nil))

	link(filepath.Join(root, "outside", "a.md"), "images/Linked.md")
	wantError(t, call(t, session, "read_graph", args{"graph": "demo"}, nil), "images/Linked.md is a link, and Linked.md leads outside the library")
	var list listGraphsOutput
	wantOK(t, call(t, session, "list_graphs", nil, &list))
	if len(list.Graphs) != 2 || !strings.Contains(list.Graphs[0].Problem, "Linked.md") || list.Graphs[1].Problem != "" {
		t.Errorf("graphs = %+v", list.Graphs)
	}
}

// TestRefusesPathsOutside gives every input that becomes a file name a path that leads elsewhere, or into a hidden folder
// such as .git, where a file could run as a hook.
func TestRefusesPathsOutside(t *testing.T) {
	root, _ := writeDemo(t)
	session := connect(t, root, "library")
	var plan savedPlanOutput
	question := args{"id": "x", "type": "essay", "prompt": "Why", "solution": "s"}
	quizContent := args{"title": "X", "questions": []args{question}}
	units := []args{{"id": "u", "title": "One"}}
	wantOK(t, call(t, session, "save_plan", args{"graph": "demo", "plan": "p", "description": "d", "guides": []string{"New"}, "text": "t"}, &plan))
	wantOK(t, call(t, session, "approve_plan", args{"graph": "demo", "plan": "p", "revision": plan.Revision}, nil))
	before := snapshot(t, root)

	outside := filepath.Join(root, "other", "x")
	for _, path := range []string{"../x", "../../other/x", "..", ".git", ".git/hooks", ".github/workflows", "../.git/hooks", `..\x`, `.git\hooks`, outside} {
		for tool, in := range map[string]args{
			"create_graph":        {"graph": path, "title": "X", "description": "d"},
			"save_learner":        {"learner": path, "description": "d", "text": "t"},
			"save_teaching_style": {"style": path, "description": "d", "text": "t"},
			"save_plan":           {"graph": "demo", "plan": path, "description": "d", "guides": []string{}, "text": "t"},
			"save_quiz":           {"graph": "demo", "quiz": path, "content": quizContent},
			"save_curriculum":     {"graph": "demo", "content": args{"id": path, "title": "X", "units": units}},
			"preview_change":      {"graph": "demo", "action": "rename", "kind": "guide", "names": []string{"Limit"}, "new_name": path},
		} {
			if msg := call(t, session, tool, in, nil); msg == "" {
				t.Errorf("%s accepted the name %q", tool, path)
			}
		}
		if path == outside {
			continue // an absolute folder is read as one inside quizzes, which is harmless
		}
		for tool, in := range map[string]args{
			"save_guide":      {"graph": "demo", "guide": "New", "folder": path, "scope": "concept", "body": "x"},
			"save_quiz":       {"graph": "demo", "quiz": "x", "folder": path, "content": quizContent},
			"save_curriculum": {"graph": "demo", "folder": path, "content": args{"id": "x", "title": "X", "units": units}},
		} {
			if msg := call(t, session, tool, in, nil); msg == "" {
				t.Errorf("%s accepted the folder %q", tool, path)
			}
		}
	}
	after := snapshot(t, root)
	if !maps.Equal(before, after) {
		t.Errorf("files changed: %q", slices.Sorted(maps.Keys(after)))
	}
}
