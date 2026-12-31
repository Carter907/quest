package bundle

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const linkedGuide = "---\nscope: definition\n---\n# Linked\n"

func symlink(t *testing.T, target, link string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(link), 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	if err := os.Symlink(target, link); err != nil {
		t.Fatalf("symlink: %v", err)
	}
}

func createLinkWorkspace(t *testing.T) string {
	t.Helper()
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "manifest.yaml"), "title: Links\nscopes: [definition]\n")
	writeFile(t, filepath.Join(root, "guides", "intro.md"), "---\nscope: definition\n---\n# Intro\n")
	return root
}

func TestCompileRefusesSourcesLinkedOutsideWorkspace(t *testing.T) {
	sources := map[string]string{
		"guides/evil.md":        linkedGuide,
		"items.yaml":            "items: []\n",
		"quizzes/evil.yaml":     "title: Evil\nitems: []\n",
		"curriculums/evil.yaml": "title: Evil\nunits: []\n",
		"manifest.yaml":         "title: Evil\nscopes: [definition]\n",
	}

	for name, content := range sources {
		t.Run(name, func(t *testing.T) {
			root := createLinkWorkspace(t)
			target := filepath.Join(t.TempDir(), "secret"+filepath.Ext(name))
			writeFile(t, target, content)
			link := filepath.Join(root, filepath.FromSlash(name))
			if err := os.RemoveAll(link); err != nil {
				t.Fatalf("remove: %v", err)
			}
			symlink(t, target, link)

			_, err := Compile(root, CompileOptions{})
			if err == nil {
				t.Fatal("expected Compile to refuse the link")
			}
			if !strings.Contains(err.Error(), name+" -> ") {
				t.Errorf("expected error to name %s, got: %v", name, err)
			}
		})
	}
}

func TestCompileNamesEveryOutsideLink(t *testing.T) {
	root := createLinkWorkspace(t)
	// A sibling sharing the workspace's name as a prefix is still outside.
	sibling := root + "-shared"
	t.Cleanup(func() { _ = os.RemoveAll(sibling) })
	writeFile(t, filepath.Join(sibling, "one.md"), linkedGuide)
	writeFile(t, filepath.Join(sibling, "two.md"), linkedGuide)
	symlink(t, filepath.Join(sibling, "one.md"), filepath.Join(root, "one.md"))
	symlink(t, filepath.Join(sibling, "two.md"), filepath.Join(root, "two.md"))

	_, err := Compile(root, CompileOptions{})
	if err == nil {
		t.Fatal("expected Compile to refuse the links")
	}
	for _, want := range []string{"one.md -> ", "two.md -> "} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("expected error to contain %q, got: %v", want, err)
		}
	}
}

func TestCompileAllowsLinksInsideWorkspace(t *testing.T) {
	root := createLinkWorkspace(t)
	symlink(t, "intro.md", filepath.Join(root, "guides", "alias.md"))

	compiled, err := Compile(root, CompileOptions{})
	if err != nil {
		t.Fatalf("Compile failed: %v", err)
	}
	if _, ok := compiled.Files["guides/alias.json"]; !ok {
		t.Error("expected guides/alias.json in the bundle")
	}
}

func TestCompileSymlinkedWorkspaceMatchesTarget(t *testing.T) {
	root := createLinkWorkspace(t)
	link := filepath.Join(t.TempDir(), "link")
	symlink(t, root, link)

	direct, err := Compile(root, CompileOptions{})
	if err != nil {
		t.Fatalf("Compile failed: %v", err)
	}
	linked, err := Compile(link, CompileOptions{})
	if err != nil {
		t.Fatalf("Compile through link failed: %v", err)
	}
	if _, ok := linked.Files["guides/intro.json"]; !ok {
		t.Error("expected guides/intro.json in the bundle")
	}
	if direct.Manifest.ReleaseHash != linked.Manifest.ReleaseHash {
		t.Errorf("release hash differs: %s vs %s", direct.Manifest.ReleaseHash, linked.Manifest.ReleaseHash)
	}
}
