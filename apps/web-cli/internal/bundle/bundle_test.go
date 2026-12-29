package bundle

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
)

func createSampleWorkspace(t *testing.T) string {
	t.Helper()
	root := t.TempDir()

	writeFile(t, filepath.Join(root, "qst.yaml"), `title: Sample Graph
description: Test workspace for qst-web compiler
scopes:
  - definition
  - explanation
tours:
  - name: Intro Tour
    guides:
      - variables
      - Foo Bar
`)

	writeFile(t, filepath.Join(root, "images", "diagram.png"), "PNGDATA-BYTES")

	writeFile(t, filepath.Join(root, "guides", "variables.md"), `---
scope: definition
tags:
  - basics
---
# Variables

See diagram: ![Memory layout](../images/diagram.png "Memory")
And HTML: <img src="../images/diagram.png" alt="mem" />
And external: ![ext](https://example.com/pic.png)
And escape attempt: ![bad](../../../../etc/passwd)
`)

	// Intentionally test slug collision between "Foo Bar" and "foo-bar"
	writeFile(t, filepath.Join(root, "guides", "Foo Bar.md"), `---
scope: explanation
prerequisites:
  - variables
sub_guides:
  - guide: variables
    segment: 1-2
---
# Foo Bar
Line two.
`)

	writeFile(t, filepath.Join(root, "guides", "foo-bar.md"), `---
scope: explanation
---
# foo-bar lowercase
`)

	writeFile(t, filepath.Join(root, "items.yaml"), `package_id: sample-items
title: Sample Items
items:
  - id: Q1
    guide_id: variables
    segment: 1-3
    scope: definition
    type: multiple_choice
    prompt: "What does this diagram show? ![d](images/diagram.png)"
    choices:
      - text: Memory
        correct: true
      - text: Disk
        correct: false
  - id: Q2
    guide_id: variables
    segment: 1-3
    scope: definition
    type: spelling
    prompt: "Spell the storage unit name:"
    spelling:
      answer: variable
      mask: v_r___le
      hint: "Holds a value"
`)

	writeFile(t, filepath.Join(root, "quizzes", "unit-1", "basics-drill.yaml"), `title: Basics Drill
description: Quick drill with ![pic](../../images/diagram.png)
tags:
  - drill
related_guides:
  - variables
items:
  - id: QZ1
    type: numerical
    prompt: "What is 2 + 2?"
    numeric:
      value: 4
      tolerance: 0
`)

	writeFile(t, filepath.Join(root, ".materials", "sheet.pdf"), "%PDF-1.4-FAKE")
	writeFile(t, filepath.Join(root, ".materials", "notes.html"), "<html>unsafe</html>")

	writeFile(t, filepath.Join(root, "curriculums", "track", "intro.yaml"), `title: Intro Track
subtitle: First steps
tags:
  - core
units:
  - id: u1
    title: Unit One
    guides:
      - variables
      - planned-guide
    quizzes:
      - unit-1/basics-drill
    materials:
      - title: Reference Sheet
        path: .materials/sheet.pdf
      - title: HTML Notes
        path: .materials/notes.html
    done_criteria:
      - Finish reading
`)

	return root
}

func writeFile(t *testing.T, path string, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatalf("mkdir %s: %v", path, err)
	}
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatalf("write %s: %v", path, err)
	}
}

func TestCompileSplitDataMediaAndDeterminism(t *testing.T) {
	ws := createSampleWorkspace(t)

	t1 := time.Date(2026, 12, 6, 5, 0, 0, 0, time.UTC)
	t2 := t1.Add(2 * time.Hour)

	b1, err := Compile(ws, CompileOptions{Now: func() time.Time { return t1 }})
	if err != nil {
		t.Fatalf("Compile #1 failed: %v", err)
	}
	b2, err := Compile(ws, CompileOptions{Now: func() time.Time { return t2 }})
	if err != nil {
		t.Fatalf("Compile #2 failed: %v", err)
	}

	if len(b1.ReleaseHash) != 16 {
		t.Fatalf("expected 16-char release hash, got %q", b1.ReleaseHash)
	}
	if b1.ReleaseHash != b2.ReleaseHash {
		t.Fatalf("release hash should be deterministic across timestamps: %q vs %q", b1.ReleaseHash, b2.ReleaseHash)
	}

	// Verify expected core files exist
	for _, required := range []string{"manifest.json", "items.json", "media/images/diagram.png"} {
		if _, ok := b1.Files[required]; !ok {
			t.Fatalf("expected file %q in compiled bundle", required)
		}
	}

	if b1.Manifest.SchemaVersion != 3 {
		t.Fatalf("expected schema_version=3, got %d", b1.Manifest.SchemaVersion)
	}

	// Verify curriculum compilation & material bundling
	if len(b1.Manifest.Curriculums) != 1 {
		t.Fatalf("expected 1 curriculum in manifest, got %d", len(b1.Manifest.Curriculums))
	}
	mc := b1.Manifest.Curriculums[0]
	if mc.FolderPath != "track" || mc.UnitCount != 1 {
		t.Fatalf("unexpected manifest curriculum summary: %+v", mc)
	}
	if _, ok := b1.Files[mc.DataPath]; !ok {
		t.Fatalf("expected compiled curriculum file %q", mc.DataPath)
	}
	if _, ok := b1.Files["materials/sheet.pdf"]; !ok {
		t.Fatalf("expected bundled PDF material at materials/sheet.pdf")
	}
	if _, ok := b1.Files["materials/notes.html"]; ok {
		t.Fatalf("disallowed HTML material should not be bundled")
	}

	// Verify manifest counts and unique data paths for colliding guide slugs
	if len(b1.Manifest.Graph.Guides) != 3 {
		t.Fatalf("expected 3 guides, got %d", len(b1.Manifest.Graph.Guides))
	}
	seenPaths := make(map[string]bool)
	var variablesPath string
	for _, g := range b1.Manifest.Graph.Guides {
		if seenPaths[g.DataPath] {
			t.Fatalf("duplicate guide data_path %q", g.DataPath)
		}
		seenPaths[g.DataPath] = true
		if _, ok := b1.Files[g.DataPath]; !ok {
			t.Fatalf("manifest references missing guide file %q", g.DataPath)
		}
		if g.FolderPath != "guides" {
			t.Fatalf("expected folder_path=\"guides\" for %q, got %q", g.ID, g.FolderPath)
		}
		if g.ID == "variables" {
			variablesPath = g.DataPath
		}
	}

	// Verify media links were rewritten and external links preserved
	var gd graph.GuideDetailDTO
	if err := json.Unmarshal(b1.Files[variablesPath].Data, &gd); err != nil {
		t.Fatalf("unmarshal variables guide: %v", err)
	}
	if !strings.Contains(gd.Body, `![Memory layout](/data/media/images/diagram.png "Memory")`) {
		t.Fatalf("expected markdown image to be rewritten, got:\n%s", gd.Body)
	}
	if !strings.Contains(gd.Body, `<img src="/data/media/images/diagram.png" alt="mem" />`) {
		t.Fatalf("expected HTML img src to be rewritten, got:\n%s", gd.Body)
	}
	if !strings.Contains(gd.Body, `![ext](https://example.com/pic.png)`) {
		t.Fatalf("expected external URL to remain unchanged, got:\n%s", gd.Body)
	}
	if len(b1.Warnings) == 0 {
		t.Fatalf("expected warning for workspace-escaping media reference")
	}

	// Verify items.json media rewrite, spelling spec, and count
	var items []quiz.QuizItemDTO
	if err := json.Unmarshal(b1.Files["items.json"].Data, &items); err != nil {
		t.Fatalf("unmarshal items.json: %v", err)
	}
	if len(items) != 2 || !strings.Contains(items[0].Prompt, "/data/media/images/diagram.png") {
		t.Fatalf("unexpected items.json payload: %+v", items)
	}
	if items[1].Type != "spelling" || items[1].Spelling == nil || items[1].Spelling.Answer != "variable" || items[1].Spelling.Mask != "v_r___le" {
		t.Fatalf("unexpected spelling item payload: %+v", items[1])
	}
	if b1.Manifest.ItemCountsByGuide["variables"] != 2 {
		t.Fatalf("expected item_counts_by_guide[variables]=2, got %d", b1.Manifest.ItemCountsByGuide["variables"])
	}

	// Verify standalone quiz
	if len(b1.Manifest.StandaloneQuizzes) != 1 {
		t.Fatalf("expected 1 standalone quiz, got %d", len(b1.Manifest.StandaloneQuizzes))
	}
	qSummary := b1.Manifest.StandaloneQuizzes[0]
	var qDetail quizzes.StandaloneQuizDetailDTO
	if err := json.Unmarshal(b1.Files[qSummary.DataPath].Data, &qDetail); err != nil {
		t.Fatalf("unmarshal standalone quiz: %v", err)
	}
	if got, want := qSummary.ItemIDs, qDetail.ItemIDs(); len(got) == 0 || !slices.Equal(got, want) {
		t.Fatalf("expected the quiz summary to list items %v, got %v", want, got)
	}
	if !strings.Contains(qDetail.Description, "/data/media/images/diagram.png") {
		t.Fatalf("expected standalone quiz description media rewrite, got %q", qDetail.Description)
	}

	// Modifying content must change release hash
	writeFile(t, filepath.Join(ws, "guides", "foo-bar.md"), "---\nscope: explanation\n---\n# changed\n")
	b3, err := Compile(ws, CompileOptions{Now: func() time.Time { return t1 }})
	if err != nil {
		t.Fatalf("Compile #3 failed: %v", err)
	}
	if b3.ReleaseHash == b1.ReleaseHash {
		t.Fatalf("expected release hash to change after content edit")
	}
}

func TestWriteToDirDataOnlyAndStandalone(t *testing.T) {
	ws := createSampleWorkspace(t)
	compiled, err := Compile(ws, CompileOptions{})
	if err != nil {
		t.Fatalf("Compile failed: %v", err)
	}

	// 1. Data-only export
	dataOut := filepath.Join(t.TempDir(), "data-out")
	if err := compiled.WriteToDir(dataOut, WriteOptions{Clean: true}); err != nil {
		t.Fatalf("WriteToDir data-only failed: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dataOut, "manifest.json")); err != nil {
		t.Fatalf("expected manifest.json in data-only output: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dataOut, "media", "images", "diagram.png")); err != nil {
		t.Fatalf("expected media file in data-only output: %v", err)
	}

	// 2. Standalone export
	viewerDir := filepath.Join(t.TempDir(), "viewer-dist")
	writeFile(t, filepath.Join(viewerDir, "index.html"), "<!doctype html><html><body>Viewer</body></html>")
	writeFile(t, filepath.Join(viewerDir, "assets", "app.js"), "console.log('viewer');")

	standaloneOut := filepath.Join(t.TempDir(), "standalone-out")
	if err := compiled.WriteToDir(standaloneOut, WriteOptions{
		Standalone: true,
		ViewerDir:  viewerDir,
		Clean:      true,
	}); err != nil {
		t.Fatalf("WriteToDir standalone failed: %v", err)
	}

	for _, expected := range []string{
		filepath.Join(standaloneOut, "index.html"),
		filepath.Join(standaloneOut, "assets", "app.js"),
		filepath.Join(standaloneOut, "data", "manifest.json"),
		filepath.Join(standaloneOut, "data", "items.json"),
		filepath.Join(standaloneOut, "data", "media", "images", "diagram.png"),
	} {
		if _, err := os.Stat(expected); err != nil {
			t.Fatalf("expected standalone file %s: %v", expected, err)
		}
	}
}

func TestCompileIntroGraphExample(t *testing.T) {
	exampleDir := filepath.Clean(filepath.Join("..", "..", "..", "..", "examples", "intro-graph"))
	if _, err := os.Stat(filepath.Join(exampleDir, "qst.yaml")); err != nil {
		t.Fatalf("monorepo intro-graph example not present at %s: %v", exampleDir, err)
	}

	compiled, err := Compile(exampleDir, CompileOptions{})
	if err != nil {
		t.Fatalf("Compile intro-graph failed: %v", err)
	}
	if compiled.Manifest.Graph.Title != "Intro to Quest Graphs" {
		t.Fatalf("unexpected graph title: %q", compiled.Manifest.Graph.Title)
	}
	if len(compiled.Manifest.Graph.Guides) != 2 {
		t.Fatalf("expected 2 guides in intro-graph, got %d", len(compiled.Manifest.Graph.Guides))
	}
	if len(compiled.Manifest.StandaloneQuizzes) != 1 {
		t.Fatalf("expected 1 standalone quiz in intro-graph, got %d", len(compiled.Manifest.StandaloneQuizzes))
	}
	if compiled.Manifest.ItemCountsByGuide["pointers"] != 1 {
		t.Fatalf("expected 1 item for pointers guide, got %d", compiled.Manifest.ItemCountsByGuide["pointers"])
	}
}

func TestCompileSanitizesPathsAndPreservesHints(t *testing.T) {
	ws1 := createSampleWorkspace(t)
	ws2 := createSampleWorkspace(t)
	fixedNow := func() time.Time { return time.Date(2026, 6, 1, 0, 0, 0, 0, time.UTC) }

	// Touch a guide file in ws2 with a different mtime to verify ReleaseHash ignores filesystem mtimes and paths.
	future := time.Now().Add(2 * time.Hour)
	if err := os.Chtimes(filepath.Join(ws2, "guides", "variables.md"), future, future); err != nil {
		t.Fatalf("chtimes: %v", err)
	}

	b1, err := Compile(ws1, CompileOptions{Now: fixedNow})
	if err != nil {
		t.Fatalf("Compile ws1 failed: %v", err)
	}
	b2, err := Compile(ws2, CompileOptions{Now: fixedNow})
	if err != nil {
		t.Fatalf("Compile ws2 failed: %v", err)
	}
	if b1.ReleaseHash != b2.ReleaseHash {
		t.Fatalf("expected identical ReleaseHash across different paths/mtimes, got %s vs %s", b1.ReleaseHash, b2.ReleaseHash)
	}

	// Ensure no absolute local paths, raw_content, or modified_at leaked into compiled JSON.
	for _, f := range b1.SortedFiles() {
		if !strings.HasSuffix(f.Path, ".json") {
			continue
		}
		text := string(f.Data)
		if strings.Contains(text, ws1) {
			t.Fatalf("compiled file %s leaked local workspace path %q", f.Path, ws1)
		}
		for _, forbidden := range []string{`"file_path"`, `"raw_content"`, `"modified_at"`} {
			if strings.Contains(text, forbidden) {
				t.Fatalf("compiled file %s contains forbidden studio-only field %s", f.Path, forbidden)
			}
		}
	}

	// Verify spelling.hint survives YAML -> JSON compilation.
	itemsJSON := string(b1.Files["items.json"].Data)
	if !strings.Contains(itemsJSON, `"hint": "Holds a value"`) {
		t.Fatalf("expected spelling hint in items.json, got: %s", itemsJSON)
	}
}

func TestCompileStrictRejectsBrokenGuideAndUnsafeMaterials(t *testing.T) {
	// 1. Empty items.yaml should marshal as [] rather than null.
	emptyWS := t.TempDir()
	writeFile(t, filepath.Join(emptyWS, "qst.yaml"), "title: Empty\nscopes: [definition]\n")
	writeFile(t, filepath.Join(emptyWS, "guides", "intro.md"), "---\nscope: definition\n---\n# Intro\n")
	writeFile(t, filepath.Join(emptyWS, "items.yaml"), "package_id: empty\ntitle: Empty Bank\n")

	compiled, err := Compile(emptyWS, CompileOptions{})
	if err != nil {
		t.Fatalf("Compile empty items.yaml failed: %v", err)
	}
	if strings.TrimSpace(string(compiled.Files["items.json"].Data)) != "[]" {
		t.Fatalf("expected empty items.json to be [], got %q", string(compiled.Files["items.json"].Data))
	}

	// 2. Symlink escaping workspace or file outside .materials/ must be rejected.
	outside := t.TempDir()
	secretFile := filepath.Join(outside, "secret.pdf")
	writeFile(t, secretFile, "%PDF-SECRET")
	writeFile(t, filepath.Join(emptyWS, "docs", "outside.pdf"), "%PDF-OUTSIDE-DIR")
	if err := os.MkdirAll(filepath.Join(emptyWS, ".materials"), 0o755); err != nil {
		t.Fatalf("mkdir .materials: %v", err)
	}
	if err := os.Symlink(secretFile, filepath.Join(emptyWS, ".materials", "escape.pdf")); err != nil {
		t.Fatalf("symlink: %v", err)
	}
	writeFile(t, filepath.Join(emptyWS, "curriculums", "sec.yaml"), `title: Security Track
units:
  - id: u1
    title: U1
    materials:
      - title: Escape Symlink
        path: .materials/escape.pdf
      - title: Outside Materials Dir
        path: docs/outside.pdf
`)
	secCompiled, err := Compile(emptyWS, CompileOptions{})
	if err != nil {
		t.Fatalf("Compile security workspace failed: %v", err)
	}
	for path := range secCompiled.Files {
		if strings.HasPrefix(path, "materials/") {
			t.Fatalf("unexpected unsafe material bundled: %s", path)
		}
	}

	// 3. Malformed guide frontmatter fails compilation strictly.
	writeFile(t, filepath.Join(emptyWS, "guides", "broken.md"), "---\nscope: [unclosed\n---\nBody\n")
	if _, err := Compile(emptyWS, CompileOptions{}); err == nil {
		t.Fatal("expected Compile to fail on malformed guide frontmatter")
	}
}
