package main

import (
	"testing"
	"time"

	"github.com/Carter907/quest/apps/studio/internal/watcher"
	"github.com/Carter907/quest/packages/qst-core/graph"
)

func TestGraphCRUDAppRPCs(t *testing.T) {
	parent := t.TempDir()
	app := NewApp()

	// 1. Create a brand new workspace without qst CLI.
	wsRes, err := app.CreateGraphWorkspace(parent, "my-graph", graph.DefaultManifestInput("My Graph", "Standalone workspace"))
	if err != nil || !wsRes.Saved || !wsRes.Validation.Valid {
		t.Fatalf("CreateGraphWorkspace failed: res=%+v err=%v", wsRes, err)
	}
	dir := wsRes.DirPath

	// 2. Create two leaf guides and a description parent guide.
	c1, err := app.CreateGuide(dir, CreateGuideRequest{
		ID:         "atoms",
		FolderPath: "01_Foundations",
		Scope:      "definition",
		Body:       "# Atoms\n\nBasic building blocks.",
		Tags:       []string{"intro"},
	})
	if err != nil || !c1.Saved {
		t.Fatalf("CreateGuide(atoms) failed: res=%+v err=%v", c1, err)
	}

	c2, err := app.CreateGuide(dir, CreateGuideRequest{
		ID:            "molecules",
		FolderPath:    "01_Foundations",
		Scope:         "definition",
		Prerequisites: []string{"atoms"},
		Body:          "# Molecules\n\nBonded atoms.",
	})
	if err != nil || !c2.Saved {
		t.Fatalf("CreateGuide(molecules) failed: res=%+v err=%v", c2, err)
	}

	c3, err := app.CreateGuide(dir, CreateGuideRequest{
		ID:    "matter_overview",
		Scope: "description",
		Body:  "# Matter\n\nAtoms line.\nMolecules line.",
		SubGuides: []SubGuideDTO{
			{Guide: "atoms", Adherence: "strict", Segment: "1-3"},
			{Guide: "molecules", Adherence: "detailed", Segment: "4-4"},
		},
	})
	if err != nil || !c3.Saved {
		t.Fatalf("CreateGuide(matter_overview) failed: res=%+v err=%v", c3, err)
	}

	// 3. Validate and inspect stats via App RPCs.
	val, err := app.ValidateGraph(dir)
	if err != nil || !val.Valid || val.ErrorCount != 0 {
		t.Fatalf("ValidateGraph failed: val=%+v err=%v", val, err)
	}
	stats, err := app.GetGraphStats(dir)
	if err != nil || stats.TotalGuides != 3 || stats.TotalPrereqEdges != 1 || stats.TotalSubGuideEdges != 2 {
		t.Fatalf("unexpected GetGraphStats: stats=%+v err=%v", stats, err)
	}

	// 4. Move guide & list folders.
	moveRes, err := app.MoveGuide(dir, "matter_overview", "02_Overviews")
	if err != nil || !moveRes.Saved || moveRes.Guide.FolderPath != "02_Overviews" {
		t.Fatalf("MoveGuide failed: res=%+v err=%v", moveRes, err)
	}
	folders, err := app.ListGuideFolders(dir)
	if err != nil || len(folders) != 2 {
		t.Fatalf("unexpected ListGuideFolders: %+v err=%v", folders, err)
	}

	// 5. SaveGuide atomic update (body + segment together).
	saveRes, err := app.SaveGuide(dir, SaveGuideRequest{
		ID:    "matter_overview",
		Scope: "description",
		Body:  "# Matter\nAtoms.\nMolecules.",
		SubGuides: []SubGuideDTO{
			{Guide: "atoms", Adherence: "strict", Segment: "1-2"},
			{Guide: "molecules", Adherence: "detailed", Segment: "3-3"},
		},
	})
	if err != nil || !saveRes.Saved {
		t.Fatalf("SaveGuide failed: res=%+v err=%v", saveRes, err)
	}

	// 6. Preview & Rename guide across workspace.
	prevRename, err := app.PreviewRenameGuide(dir, "atoms", "atomic_units")
	if err != nil || !prevRename.CanProceed || len(prevRename.ReferencingPrereqGuides) != 1 || len(prevRename.ReferencingSubGuideParents) != 1 {
		t.Fatalf("unexpected PreviewRenameGuide: %+v err=%v", prevRename, err)
	}
	renameRes, err := app.RenameGuide(dir, "atoms", "atomic_units")
	if err != nil || !renameRes.Saved || !renameRes.Validation.Valid {
		t.Fatalf("RenameGuide failed: res=%+v err=%v", renameRes, err)
	}

	// 7. Preview & Delete guide with unlink.
	prevDel, err := app.PreviewDeleteGuide(dir, "molecules", true)
	if err != nil || !prevDel.CanProceed {
		t.Fatalf("unexpected PreviewDeleteGuide: %+v err=%v", prevDel, err)
	}
	delRes, err := app.DeleteGuide(dir, "molecules", DeleteGuideOptions{
		UnlinkReferences: true,
		ItemAction:       "delete",
	})
	if err != nil || !delRes.Saved || !delRes.Validation.Valid {
		t.Fatalf("DeleteGuide failed: res=%+v err=%v", delRes, err)
	}

	finalVal, err := app.ValidateGraph(dir)
	if err != nil || !finalVal.Valid {
		t.Fatalf("final ValidateGraph failed: %+v err=%v", finalVal, err)
	}
}

func TestAppWindowCloseGuard(t *testing.T) {
	app := NewApp()

	// Clean state allows immediate close.
	if app.beforeClose(nil) {
		t.Fatalf("expected beforeClose to allow close when clean")
	}

	// Dirty state prevents close.
	app.SetHasUnsavedChanges(true)
	if !app.beforeClose(nil) {
		t.Fatalf("expected beforeClose to prevent close when dirty")
	}

	// Clearing dirty state allows close again.
	app.SetHasUnsavedChanges(false)
	if app.beforeClose(nil) {
		t.Fatalf("expected beforeClose to allow close after clearing dirty flag")
	}

	// ConfirmClose bypasses the guard even if dirty was previously set.
	app.SetHasUnsavedChanges(true)
	app.ConfirmClose()
	if app.beforeClose(nil) {
		t.Fatalf("expected beforeClose to allow close after ConfirmClose")
	}
}

func TestQuizItemMutationsSuppressWatcher(t *testing.T) {
	parent := t.TempDir()
	app := NewApp()

	wsRes, err := app.CreateGraphWorkspace(parent, "quiz-watch", graph.DefaultManifestInput("Quiz Watch", ""))
	if err != nil || !wsRes.Saved {
		t.Fatalf("CreateGraphWorkspace failed: res=%+v err=%v", wsRes, err)
	}
	dir := wsRes.DirPath

	if _, err := app.CreateGuide(dir, CreateGuideRequest{
		ID:    "basics",
		Scope: "definition",
		Body:  "# Basics\nLine 2.",
	}); err != nil {
		t.Fatalf("CreateGuide failed: %v", err)
	}

	events := make(chan watcher.ChangeEvent, 4)
	app.watcher = watcher.New(30*time.Millisecond, func(ev watcher.ChangeEvent) {
		events <- ev
	})
	if err := app.watcher.Watch(dir); err != nil {
		t.Fatalf("Watch failed: %v", err)
	}
	defer app.watcher.Stop()

	err = app.SaveQuizItem(dir, QuizItemDTO{
		ID:       "q-1",
		GuideID:  "basics",
		Segment:  "1-2",
		Scope:    "definition",
		Type:     "essay",
		Prompt:   "Explain the basics.",
		Solution: "Line 2.",
	})
	if err != nil {
		t.Fatalf("SaveQuizItem failed: %v", err)
	}

	select {
	case ev := <-events:
		t.Fatalf("expected SaveQuizItem to suppress watcher, got event: %+v", ev)
	case <-time.After(150 * time.Millisecond):
	}

	if err := app.DeleteQuizItem(dir, "q-1"); err != nil {
		t.Fatalf("DeleteQuizItem failed: %v", err)
	}

	select {
	case ev := <-events:
		t.Fatalf("expected DeleteQuizItem to suppress watcher, got event: %+v", ev)
	case <-time.After(150 * time.Millisecond):
	}
}
