package main

import (
	"bufio"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime/debug"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// TestMain lets the test binary stand in for quest, so tests can start it as a separate process.
func TestMain(m *testing.M) {
	if os.Getenv("QUEST_TEST_MAIN") == "1" {
		main()
		os.Exit(0)
	}
	os.Exit(m.Run())
}

func questCommand(t *testing.T, args ...string) *exec.Cmd {
	t.Helper()
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(exe, args...)
	config := t.TempDir()
	// These set the user's config folder on Linux, macOS and Windows.
	cmd.Env = append(os.Environ(), "QUEST_TEST_MAIN=1", "XDG_CONFIG_HOME="+config, "HOME="+config, "AppData="+config)
	return cmd
}

func TestMCPOverStandardIO(t *testing.T) {
	lib := t.TempDir()
	graph := filepath.Join(lib, "demo")
	if err := os.Mkdir(graph, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(graph, "manifest.yaml"), []byte("title: Demo\nscopes: [concept]\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	client := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1"}, nil)
	session, err := client.Connect(ctx, &mcp.CommandTransport{Command: questCommand(t, "mcp", lib)}, nil)
	if err != nil {
		t.Fatal(err)
	}
	res, err := session.CallTool(ctx, &mcp.CallToolParams{Name: "list_graphs"})
	if err != nil || res.IsError || !strings.Contains(res.Content[0].(*mcp.TextContent).Text, `"Demo"`) {
		t.Errorf("list_graphs returned %+v, %v", res, err)
	}
	// Closing the connection must end the program without an error.
	if err := session.Close(); err != nil {
		t.Errorf("quest didn't exit cleanly: %v", err)
	}
}

func TestBadCommands(t *testing.T) {
	for _, tt := range []struct {
		args []string
		want string
	}{
		{[]string{"mcp"}, "needs one library folder"},
		{[]string{"mcp", filepath.Join(t.TempDir(), "gone")}, "can't open the library"},
		{[]string{"serve"}, "needs one library folder"},
		{[]string{"serve", "a", "b"}, "needs one library folder"},
		{[]string{"serve", filepath.Join(t.TempDir(), "gone")}, "can't open the library"},
		{[]string{"serve", t.TempDir(), "--port", "x"}, "invalid value"},
		{[]string{"nope"}, "unknown command"},
		{[]string{"check", t.TempDir()}, "isn't a graph"},
		{[]string{"check", "a", "b"}, "needs one graph folder"},
		{[]string{"check", "a", "--publish", "b"}, "needs one graph folder"},
		{[]string{"build", t.TempDir()}, "isn't a graph"},
		{[]string{"build", "a", "b"}, "needs one graph folder"},
		{[]string{"build", "a", "--out", ""}, "--out needs a folder"},
	} {
		cmd := questCommand(t, tt.args...)
		var stderr strings.Builder
		cmd.Stderr = &stderr
		out, err := cmd.Output()
		if err == nil || !strings.Contains(stderr.String(), tt.want) || len(out) != 0 {
			t.Errorf("quest %v: err %v, stdout %q, stderr %q", tt.args, err, out, stderr.String())
		}
	}
}

func TestVersion(t *testing.T) {
	out, err := questCommand(t, "version").Output()
	if err != nil || strings.TrimSpace(string(out)) != version() || version() == "" {
		t.Errorf("printed %q, %v, want %q", out, err, version())
	}
}

func TestModuleVersion(t *testing.T) {
	for recorded, want := range map[string]string{
		"v0.4.0":      "0.4.0",
		"v0.4.0-rc.1": "0.4.0-rc.1",
		"(devel)":     "(devel)",
	} {
		info := &debug.BuildInfo{Main: debug.Module{Version: recorded}}
		if got := moduleVersion(info); got != want {
			t.Errorf("moduleVersion(%q) = %q, want %q", recorded, got, want)
		}
	}
}

func TestServeReopensLastFolder(t *testing.T) {
	lib := t.TempDir()
	var env []string
	for _, args := range [][]string{{"serve", lib, "--port", "0"}, {"serve", "--port", "0"}} {
		cmd := questCommand(t, args...)
		if env == nil {
			env = cmd.Env
		}
		cmd.Env = env // the same config folder both times
		var stderr strings.Builder
		cmd.Stderr = &stderr
		stdout, err := cmd.StdoutPipe()
		if err != nil {
			t.Fatal(err)
		}
		if err := cmd.Start(); err != nil {
			t.Fatal(err)
		}
		printed := ""
		for lines := bufio.NewScanner(stdout); !strings.Contains(printed, "/open?token=") && lines.Scan(); {
			printed += lines.Text() + "\n"
		}
		_ = cmd.Process.Kill()
		_ = cmd.Wait() // it was killed, so this is always an error
		if strings.Contains(stderr.String(), "built without its browser app") {
			t.Skip("needs the browser app")
		}
		if !strings.Contains(printed, "/open?token=") || strings.Contains(printed, "Reopening "+lib+"\n") != (len(args) == 3) {
			t.Errorf("quest %v printed %q, %q", args, printed, stderr.String())
		}
	}
}

func TestCheck(t *testing.T) {
	dir := t.TempDir()
	write := func(name string, content string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("manifest.yaml", "title: Demo\nscopes: [concept]\n")
	write("Loops.md", "---\nscope: concept\n---\n# Loops\n")
	question := func(guide string) string {
		return "items: [{id: q1, guide_id: " + guide + ", type: essay, prompt: Why}]\n"
	}

	const warning = "warning: items.yaml: question \"q1\": essay question has no solution or feedback\n"
	for _, tt := range []struct {
		guide, want string
		fails       bool
	}{
		{"Loops", warning + "0 errors, 1 warnings\n", false},
		{"Gone", "error: items.yaml: question \"q1\": guide \"Gone\" doesn't exist\n" + warning + "1 errors, 1 warnings\n", true},
	} {
		write("items.yaml", question(tt.guide))
		// Once by path, and once from inside the graph.
		byPath, inside := questCommand(t, "check", dir), questCommand(t, "check")
		inside.Dir = dir
		for _, cmd := range []*exec.Cmd{byPath, inside} {
			out, err := cmd.Output()
			if (err != nil) != tt.fails || string(out) != tt.want {
				t.Errorf("quest check with guide %s: err %v, output %q", tt.guide, err, out)
			}
		}
	}
}

func TestCheckPublish(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "demo")
	if err := os.Mkdir(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for name, content := range map[string]string{
		"manifest.yaml": "title: Demo\nscopes: [concept]\n",
		"Loops.md":      "---\nscope: concept\n---\n# Loops\n",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	if out, err := questCommand(t, "check", dir).Output(); err != nil || string(out) != "0 errors, 0 warnings\n" {
		t.Errorf("quest check: err %v, output %q", err, out)
	}
	// The flag can come before or after the folder.
	for _, args := range [][]string{{"check", "--publish", dir}, {"check", dir, "--publish"}} {
		out, err := questCommand(t, args...).Output()
		if err == nil || !strings.HasPrefix(string(out), "error: the manifest has no authors\n") ||
			!strings.HasSuffix(string(out), "2 errors, 2 warnings\n") {
			t.Errorf("quest %v: err %v, output %q", args, err, out)
		}
	}
}

// TestCannotPublishOrCommit checks that no package of ours can start another program, such as git, or use the network.
// That includes the engine, which is in the qst module.
// The MCP SDK can do both, but only for features that quest doesn't use. There are two exceptions. Only webserver may
// use the network, and it may only answer requests. Only packages/whisper may start a program, which is Whisper, and
// only webserver may use that package, so it's out of Claude's reach.
func TestCannotPublishOrCommit(t *testing.T) {
	if _, err := exec.LookPath("go"); err != nil {
		t.Skip("needs the go command")
	}
	const format = `{{if .Module}}{{.ImportPath}} {{join .Imports " "}}{{end}}`
	out, err := exec.Command("go", "list", "-deps", "-f", format, ".").Output()
	if err != nil {
		t.Fatal(err)
	}
	const (
		whisper = "github.com/Carter907/quest/packages/whisper"
		engine  = "github.com/Carter907/qst/engine/workspace"
	)
	checked := map[string]bool{}
	for line := range strings.Lines(string(out)) {
		names := strings.Fields(line)
		if !strings.HasPrefix(names[0], "github.com/Carter907/") {
			continue
		}
		checked[names[0]] = true
		isWebserver := strings.HasSuffix(names[0], "/apps/local/internal/webserver")
		for _, name := range names[1:] {
			// net/url only works with the text of addresses, so it can't reach the network.
			network := name == "net" || strings.HasPrefix(name, "net/") && name != "net/url"
			if name == "os/exec" && names[0] != whisper || (network || name == whisper) && !isWebserver {
				t.Errorf("%s imports %s", names[0], name)
			}
		}
	}
	if !checked[whisper] || !checked[engine] {
		t.Fatalf("expected more packages: %v", checked)
	}

	files, err := filepath.Glob("../../internal/webserver/*.go")
	if err != nil || len(files) == 0 {
		t.Fatalf("found no webserver files: %v", err)
	}
	sends := regexp.MustCompile(`\bnet\.(Dial|Lookup|Resolver)|\bhttp\.(Get|Head|Post|Client|DefaultClient|NewRequest|Transport|DefaultTransport)\b`)
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") {
			continue
		}
		source, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if found := sends.Find(source); found != nil {
			t.Errorf("%s can send requests with %s", file, found)
		}
	}
}
