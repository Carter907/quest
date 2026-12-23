package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/practice"
	"github.com/Carter907/quest/packages/qst-core/quiz"
)

func setupCascadeWorkspace(t *testing.T) string {
	t.Helper()
	parent := t.TempDir()

	wsRes, err := graph.CreateWorkspace(parent, "cascade-ws", graph.DefaultManifestInput("Cascade Test", ""))
	if err != nil || !wsRes.Saved {
		t.Fatalf("CreateWorkspace failed: %+v %v", wsRes, err)
	}
	dir := wsRes.DirPath

	// Create def_a, def_b (prereq def_a), desc_parent (sub_guides: def_a, def_b), desc_single (sub_guides: def_a).
	for _, req := range []graph.CreateGuideRequest{
		{
			ID:         "def_a",
			FolderPath: "01_Core",
			Scope:      "definition",
			Body:       "# Def A\nAlpha concept.",
		},
		{
			ID:            "def_b",
			FolderPath:    "01_Core",
			Scope:         "definition",
			Prerequisites: []string{"def_a"},
			Body:          "# Def B\nBeta concept.",
		},
		{
			ID:    "desc_parent",
			Scope: "description",
			Body:  "# Parent\nLine 2\nLine 3\nLine 4",
			SubGuides: []graph.SubGuideDTO{
				{Guide: "def_a", Adherence: "strict", Segment: "1-2"},
				{Guide: "def_b", Adherence: "detailed", Segment: "3-4"},
			},
		},
		{
			ID:    "desc_single",
			Scope: "description",
			Body:  "# Single\nLine 2",
			SubGuides: []graph.SubGuideDTO{
				{Guide: "def_a", Adherence: "strict", Segment: "1-2"},
			},
		},
	} {
		res, err := graph.CreateGuide(dir, req)
		if err != nil || !res.Saved {
			t.Fatalf("CreateGuide(%s) failed: %+v %v", req.ID, res, err)
		}
	}

	// Add a manifest tour referencing def_a and def_b.
	mInput := graph.DefaultManifestInput("Cascade Test", "")
	mInput.Tours = []graph.TourDTO{{Name: "Main Tour", Guides: []string{"def_a", "def_b", "desc_parent"}}}
	if res, err := graph.UpdateManifest(dir, mInput); err != nil || !res.Saved {
		t.Fatalf("UpdateManifest failed: %+v %v", res, err)
	}

	// Add items.yaml questions anchored to def_a and def_b.
	for _, it := range []quiz.QuizItemDTO{
		{
			ID:      "Q_A1",
			GuideID: "def_a",
			Type:    "true_false",
			Prompt:  "Def A is foundational.",
			Choices: []quiz.QuizChoiceDTO{
				{Text: "True", Correct: true},
				{Text: "False", Correct: false},
			},
		},
		{
			ID:      "Q_B1",
			GuideID: "def_b",
			Type:    "true_false",
			Prompt:  "Def B builds on A.",
			Choices: []quiz.QuizChoiceDTO{
				{Text: "True", Correct: true},
				{Text: "False", Correct: false},
			},
		},
	} {
		if err := quiz.SaveItem(dir, it); err != nil {
			t.Fatalf("SaveItem(%s) failed: %v", it.ID, err)
		}
	}

	// Add a curriculum with comments, shorthand string ref, and mapping ref.
	if err := os.MkdirAll(filepath.Join(dir, "curriculums"), 0755); err != nil {
		t.Fatal(err)
	}
	currYAML := `# Track comment that must survive rename
id: core-track
title: Core Track
units:
  - id: u1
    title: Unit 1
    guides:
      - def_a
      - id: def_b
        title: Beta Guide
`
	if err := os.WriteFile(filepath.Join(dir, "curriculums", "core-track.yaml"), []byte(currYAML), 0644); err != nil {
		t.Fatal(err)
	}

	// Record practice attempts and a curriculum guide checkoff.
	if err := practice.RecordAttempt(dir, "Q_A1", "def_a", true); err != nil {
		t.Fatal(err)
	}
	if err := practice.RecordAttempt(dir, "Q_B1", "def_b", true); err != nil {
		t.Fatal(err)
	}
	if _, err := practice.SetCurriculumCheck(dir, practice.CurriculumUnitItemKey("core-track", "u1", "guide", "def_a"), true); err != nil {
		t.Fatal(err)
	}

	return dir
}

func TestPreviewAndRenameGuideCascade(t *testing.T) {
	dir := setupCascadeWorkspace(t)

	// 1. Preview rename def_a -> alpha_def
	preview, err := PreviewRenameGuide(dir, "def_a", "alpha_def")
	if err != nil {
		t.Fatalf("PreviewRenameGuide failed: %v", err)
	}
	if !preview.CanProceed || len(preview.BlockingErrors) != 0 {
		t.Fatalf("expected rename preview to allow proceeding: %+v", preview)
	}
	if len(preview.ReferencingPrereqGuides) != 1 || preview.ReferencingPrereqGuides[0] != "def_b" {
		t.Errorf("unexpected ReferencingPrereqGuides: %+v", preview.ReferencingPrereqGuides)
	}
	if len(preview.ReferencingSubGuideParents) != 2 {
		t.Errorf("expected 2 sub_guide parents, got: %+v", preview.ReferencingSubGuideParents)
	}
	if len(preview.ReferencingTours) != 1 || preview.ReferencingTours[0] != "Main Tour" {
		t.Errorf("unexpected ReferencingTours: %+v", preview.ReferencingTours)
	}
	if preview.QuizItemCount != 1 {
		t.Errorf("expected QuizItemCount=1, got %d", preview.QuizItemCount)
	}
	if len(preview.CurriculumRefs) != 1 || preview.CurriculumRefs[0].CurriculumID != "core-track" {
		t.Errorf("unexpected CurriculumRefs: %+v", preview.CurriculumRefs)
	}
	if preview.PracticeRecordCount != 1 {
		t.Errorf("expected PracticeRecordCount=1, got %d", preview.PracticeRecordCount)
	}

	// 2. Colliding rename is blocked in preview.
	badPrev, err := PreviewRenameGuide(dir, "def_a", "def_b")
	if err != nil {
		t.Fatalf("PreviewRenameGuide collision failed: %v", err)
	}
	if badPrev.CanProceed || len(badPrev.BlockingErrors) == 0 {
		t.Fatalf("expected colliding rename to be blocked: %+v", badPrev)
	}

	// 3. Execute atomic cascade rename def_a -> alpha_def.
	res, err := RenameGuide(dir, "def_a", "alpha_def")
	if err != nil || !res.Saved || !res.Validation.Valid {
		t.Fatalf("RenameGuide failed: res=%+v err=%v", res, err)
	}

	// Verify graph passes full disk validation.
	val, err := graph.Validate(dir)
	if err != nil || !val.Valid {
		t.Fatalf("graph invalid after rename: val=%+v err=%v", val, err)
	}

	// Verify referencing guide prereqs & sub_guides updated.
	defB, err := graph.GetGuide(dir, "def_b")
	if err != nil || len(defB.Prerequisites) != 1 || defB.Prerequisites[0] != "alpha_def" {
		t.Fatalf("def_b prereqs not updated: %+v err=%v", defB, err)
	}
	descSingle, err := graph.GetGuide(dir, "desc_single")
	if err != nil || len(descSingle.SubGuides) != 1 || descSingle.SubGuides[0].Guide != "alpha_def" {
		t.Fatalf("desc_single sub_guides not updated: %+v err=%v", descSingle, err)
	}

	// Verify manifest tour updated.
	tourGuides, err := graph.GetTourGuides(dir, "Main Tour")
	if err != nil || tourGuides[0] != "alpha_def" {
		t.Fatalf("manifest tour not updated: %+v err=%v", tourGuides, err)
	}

	// Verify items.yaml updated.
	items, err := quiz.GetItems(dir, "alpha_def")
	if err != nil || len(items) != 1 || items[0].ID != "Q_A1" {
		t.Fatalf("items.yaml not updated: %+v err=%v", items, err)
	}

	// Verify curriculum YAML updated AND comment preserved.
	currRaw, err := os.ReadFile(filepath.Join(dir, "curriculums", "core-track.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(currRaw), "# Track comment that must survive rename") {
		t.Fatalf("expected curriculum YAML comment to be preserved:\n%s", string(currRaw))
	}
	currDetail, err := curriculum.Get(dir, "core-track")
	if err != nil || currDetail.Units[0].Guides[0].ID != "alpha_def" || currDetail.Units[0].Guides[0].Status != "available" {
		t.Fatalf("curriculum not updated cleanly: %+v err=%v", currDetail, err)
	}
	progMap, err := practice.GetCurriculumProgress(dir)
	if err != nil || !progMap[currDetail.Units[0].Guides[0].CheckKey].Completed {
		t.Fatalf("expected curriculum manual guide checkoff to survive rename, got %+v err=%v", progMap, err)
	}

	// Verify practice history record updated.
	rec, err := practice.GetRecord(dir, "Q_A1")
	if err != nil || rec == nil || rec.GuideID != "alpha_def" {
		t.Fatalf("practice history record not updated: %+v err=%v", rec, err)
	}

	// 4. Case-only rename on mapping curriculum ref (def_b -> Def_B).
	caseRes, err := RenameGuide(dir, "def_b", "Def_B")
	if err != nil || !caseRes.Saved {
		t.Fatalf("case-only RenameGuide failed: %+v err=%v", caseRes, err)
	}
	currDetail, err = curriculum.Get(dir, "core-track")
	if err != nil || currDetail.Units[0].Guides[1].ID != "Def_B" || currDetail.Units[0].Guides[1].Title != "Beta Guide" {
		t.Fatalf("mapping curriculum ref did not preserve title on rename: %+v err=%v", currDetail.Units[0].Guides, err)
	}
}

func TestPreviewAndDeleteGuideBlockingAndCascade(t *testing.T) {
	dir := setupCascadeWorkspace(t)

	// 1. Deleting def_a would leave desc_single with 0 sub_guides (require_subguides: true) -> BLOCKED!
	prevBlocked, err := PreviewDeleteGuide(dir, "def_a", true)
	if err != nil {
		t.Fatalf("PreviewDeleteGuide(def_a) failed: %v", err)
	}
	if prevBlocked.CanProceed || len(prevBlocked.BlockingErrors) == 0 {
		t.Fatalf("expected def_a delete to be blocked due to desc_single: %+v", prevBlocked)
	}
	foundViolator := false
	for _, parent := range prevBlocked.ReferencingSubGuideParents {
		if parent.ParentGuideID == "desc_single" && parent.WouldViolateRequireSubguides {
			foundViolator = true
		}
	}
	if !foundViolator {
		t.Fatalf("expected desc_single flagged with WouldViolateRequireSubguides=true: %+v", prevBlocked.ReferencingSubGuideParents)
	}

	delBlocked, err := DeleteGuide(dir, "def_a", DeleteGuideOptions{UnlinkReferences: true, ItemAction: "delete"})
	if err != nil || delBlocked.Saved {
		t.Fatalf("expected DeleteGuide(def_a) to be blocked without writing: %+v err=%v", delBlocked, err)
	}
	if _, err := graph.GetGuide(dir, "def_a"); err != nil {
		t.Fatal("blocked delete should not have removed def_a")
	}

	// 2. Deleting def_b with UnlinkReferences=true and ItemAction="delete" succeeds because desc_parent still has def_a!
	prevOK, err := PreviewDeleteGuide(dir, "def_b", true)
	if err != nil || !prevOK.CanProceed {
		t.Fatalf("expected def_b delete preview to succeed: %+v err=%v", prevOK, err)
	}

	delOK, err := DeleteGuide(dir, "def_b", DeleteGuideOptions{UnlinkReferences: true, ItemAction: "delete"})
	if err != nil || !delOK.Saved || !delOK.Validation.Valid {
		t.Fatalf("DeleteGuide(def_b) failed: %+v err=%v", delOK, err)
	}

	// Verify disk graph is still valid, desc_parent has only def_a, tour unlinked def_b, Q_B1 deleted, Q_A1 preserved.
	val, err := graph.Validate(dir)
	if err != nil || !val.Valid {
		t.Fatalf("graph invalid after delete: %+v err=%v", val, err)
	}
	parentG, err := graph.GetGuide(dir, "desc_parent")
	if err != nil || len(parentG.SubGuides) != 1 || parentG.SubGuides[0].Guide != "def_a" {
		t.Fatalf("desc_parent sub_guides not unlinked cleanly: %+v", parentG)
	}
	itemsB, _ := quiz.GetItems(dir, "def_b")
	itemsA, _ := quiz.GetItems(dir, "def_a")
	if len(itemsB) != 0 || len(itemsA) != 1 {
		t.Fatalf("unexpected items after delete: itemsB=%d itemsA=%d", len(itemsB), len(itemsA))
	}
	recB, _ := practice.GetRecord(dir, "Q_B1")
	if recB != nil {
		t.Fatalf("expected Q_B1 practice record deleted, got %+v", recB)
	}

	// 3. Delete with ItemAction="orphan" keeps items.yaml intact.
	dir2 := setupCascadeWorkspace(t)
	delOrphan, err := DeleteGuide(dir2, "def_b", DeleteGuideOptions{UnlinkReferences: true, ItemAction: "orphan"})
	if err != nil || !delOrphan.Saved {
		t.Fatalf("DeleteGuide orphan failed: %+v err=%v", delOrphan, err)
	}
	orphanItems, _ := quiz.GetItems(dir2, "def_b")
	if len(orphanItems) != 1 {
		t.Fatalf("expected orphaned item to remain in items.yaml, got %d", len(orphanItems))
	}
}

func TestDeleteAndRenameWithUnrelatedBrokenGuide(t *testing.T) {
	dir := setupCascadeWorkspace(t)

	// Drop two plain markdown files missing frontmatter into the workspace.
	if err := os.WriteFile(filepath.Join(dir, "uninit_1.md"), []byte("# Uninit 1\n"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "uninit_2.md"), []byte("# Uninit 2\n"), 0644); err != nil {
		t.Fatal(err)
	}

	// 1. Deleting uninit_1 succeeds even though uninit_2 still has missing frontmatter.
	prevDel, err := PreviewDeleteGuide(dir, "uninit_1", true)
	if err != nil || !prevDel.CanProceed || len(prevDel.BlockingErrors) != 0 {
		t.Fatalf("expected uninit_1 delete preview to proceed despite uninit_2: %+v err=%v", prevDel, err)
	}
	delRes, err := DeleteGuide(dir, "uninit_1", DeleteGuideOptions{UnlinkReferences: true, ItemAction: "orphan"})
	if err != nil || !delRes.Saved {
		t.Fatalf("expected DeleteGuide(uninit_1) to succeed: %+v err=%v", delRes, err)
	}

	// 2. Deleting def_a is STILL strictly blocked due to desc_single requiring sub-guides.
	blockedDel, err := PreviewDeleteGuide(dir, "def_a", true)
	if err != nil || blockedDel.CanProceed || len(blockedDel.BlockingErrors) == 0 {
		t.Fatalf("expected def_a delete to remain blocked: %+v err=%v", blockedDel, err)
	}
	for _, iss := range blockedDel.BlockingErrors {
		if iss.GuideID == "uninit_2" {
			t.Fatalf("unrelated pre-existing error on uninit_2 should not appear in blocking errors: %+v", blockedDel.BlockingErrors)
		}
	}

	// 3. Renaming uninit_2 -> renamed_uninit succeeds despite its pre-existing missing frontmatter.
	prevRen, err := PreviewRenameGuide(dir, "uninit_2", "renamed_uninit")
	if err != nil || !prevRen.CanProceed {
		t.Fatalf("expected renaming uninit_2 to be allowed: %+v err=%v", prevRen, err)
	}
	renRes, err := RenameGuide(dir, "uninit_2", "renamed_uninit")
	if err != nil || !renRes.Saved {
		t.Fatalf("expected RenameGuide(uninit_2) to succeed: %+v err=%v", renRes, err)
	}
	if _, err := graph.GetGuide(dir, "renamed_uninit"); err != nil {
		t.Fatalf("expected renamed_uninit to exist after rename: %v", err)
	}
}
