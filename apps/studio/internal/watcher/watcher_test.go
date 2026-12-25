package watcher

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestWorkspaceWatcherDetectsGraphItemsAndQuizzes(t *testing.T) {
	dir := t.TempDir()
	guidesDir := filepath.Join(dir, "guides")
	if err := os.MkdirAll(guidesDir, 0755); err != nil {
		t.Fatalf("mkdir guides: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "qst.yaml"), []byte("title: Test\n"), 0644); err != nil {
		t.Fatalf("write qst.yaml: %v", err)
	}

	events := make(chan ChangeEvent, 8)
	w := New(40*time.Millisecond, func(ev ChangeEvent) {
		events <- ev
	})
	defer w.Stop()

	if err := w.Watch(dir); err != nil {
		t.Fatalf("Watch failed: %v", err)
	}

	// 1. Adding a markdown guide triggers Graph: true
	if err := os.WriteFile(filepath.Join(guidesDir, "intro.md"), []byte("---\nscope: definition\n---\nHello\n"), 0644); err != nil {
		t.Fatalf("write intro.md: %v", err)
	}
	select {
	case ev := <-events:
		if !ev.Graph {
			t.Fatalf("expected Graph=true for new guide, got %+v", ev)
		}
	case <-time.After(1 * time.Second):
		t.Fatal("timed out waiting for guide change event")
	}

	// 2. Writing .practice_history.json should be ignored
	if err := os.WriteFile(filepath.Join(dir, ".practice_history.json"), []byte(`{"records":{}}`), 0644); err != nil {
		t.Fatalf("write practice history: %v", err)
	}
	select {
	case ev := <-events:
		t.Fatalf("expected .practice_history.json to be ignored, got %+v", ev)
	case <-time.After(150 * time.Millisecond):
		// expected
	}

	// 3. Updating items.yaml triggers Items: true
	if err := os.WriteFile(filepath.Join(dir, "items.yaml"), []byte("items: []\n"), 0644); err != nil {
		t.Fatalf("write items.yaml: %v", err)
	}
	select {
	case ev := <-events:
		if !ev.Items {
			t.Fatalf("expected Items=true for items.yaml, got %+v", ev)
		}
	case <-time.After(1 * time.Second):
		t.Fatal("timed out waiting for items.yaml change event")
	}

	// 4. Creating quizzes/ directory and adding a quiz file triggers Quizzes: true
	quizzesDir := filepath.Join(dir, "quizzes")
	if err := os.MkdirAll(quizzesDir, 0755); err != nil {
		t.Fatalf("mkdir quizzes: %v", err)
	}
	if err := os.WriteFile(filepath.Join(quizzesDir, "drill.yaml"), []byte("title: Drill\nitems: []\n"), 0644); err != nil {
		t.Fatalf("write drill.yaml: %v", err)
	}
	select {
	case ev := <-events:
		if !ev.Quizzes {
			t.Fatalf("expected Quizzes=true for quizzes/drill.yaml, got %+v", ev)
		}
	case <-time.After(1 * time.Second):
		t.Fatal("timed out waiting for quizzes change event")
	}

	// 5. Creating curriculums/ directory and adding a curriculum YAML triggers Curriculums: true
	currDir := filepath.Join(dir, "curriculums")
	if err := os.MkdirAll(currDir, 0755); err != nil {
		t.Fatalf("mkdir curriculums: %v", err)
	}
	if err := os.WriteFile(filepath.Join(currDir, "sprint.yaml"), []byte("title: Sprint\nunits: []\n"), 0644); err != nil {
		t.Fatalf("write sprint.yaml: %v", err)
	}
	select {
	case ev := <-events:
		if !ev.Curriculums {
			t.Fatalf("expected Curriculums=true for curriculums/sprint.yaml, got %+v", ev)
		}
	case <-time.After(1 * time.Second):
		t.Fatal("timed out waiting for curriculums change event")
	}
}

func TestWorkspaceWatcherSuppressesSelfWritesAndWatchesNewSubdirs(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "manifest.yaml"), []byte("title: Test\n"), 0644); err != nil {
		t.Fatalf("write manifest: %v", err)
	}

	events := make(chan ChangeEvent, 8)
	w := New(30*time.Millisecond, func(ev ChangeEvent) {
		events <- ev
	})
	defer w.Stop()

	if err := w.Watch(dir); err != nil {
		t.Fatalf("Watch failed: %v", err)
	}

	// Suppress for 200ms and perform Studio writes (including creating a new guide subfolder).
	w.Suppress(200 * time.Millisecond)
	subDir := filepath.Join(dir, "01_Module")
	if err := os.MkdirAll(subDir, 0755); err != nil {
		t.Fatalf("mkdir 01_Module: %v", err)
	}
	if err := os.WriteFile(filepath.Join(subDir, "self_saved.md"), []byte("---\nscope: definition\n---\nSelf\n"), 0644); err != nil {
		t.Fatalf("write self_saved.md: %v", err)
	}

	// No event should be emitted during suppression window.
	select {
	case ev := <-events:
		t.Fatalf("expected self-write to be suppressed, got %+v", ev)
	case <-time.After(260 * time.Millisecond):
		// expected: suppression window has now also expired
	}

	// An external edit inside the newly created subfolder after suppression expires MUST still fire!
	if err := os.WriteFile(filepath.Join(subDir, "external.md"), []byte("---\nscope: definition\n---\nExternal\n"), 0644); err != nil {
		t.Fatalf("write external.md: %v", err)
	}
	select {
	case ev := <-events:
		if !ev.Graph {
			t.Fatalf("expected Graph=true for external edit in new subdir, got %+v", ev)
		}
	case <-time.After(1 * time.Second):
		t.Fatal("timed out waiting for external edit in newly created subdir")
	}
}

func TestWorkspaceWatcherWatchesSymlinkedRoot(t *testing.T) {
	dir := t.TempDir()
	guidesDir := filepath.Join(dir, "guides")
	if err := os.MkdirAll(guidesDir, 0755); err != nil {
		t.Fatalf("mkdir guides: %v", err)
	}
	link := filepath.Join(t.TempDir(), "link")
	if err := os.Symlink(dir, link); err != nil {
		t.Fatalf("symlink: %v", err)
	}

	events := make(chan ChangeEvent, 8)
	w := New(40*time.Millisecond, func(ev ChangeEvent) {
		events <- ev
	})
	defer w.Stop()

	if err := w.Watch(link); err != nil {
		t.Fatalf("Watch failed: %v", err)
	}
	if err := os.WriteFile(filepath.Join(guidesDir, "intro.md"), []byte("---\nscope: definition\n---\nHello\n"), 0644); err != nil {
		t.Fatalf("write intro.md: %v", err)
	}
	select {
	case ev := <-events:
		if !ev.Graph {
			t.Fatalf("expected Graph=true for new guide, got %+v", ev)
		}
	case <-time.After(1 * time.Second):
		t.Fatal("timed out waiting for guide change event")
	}
}
