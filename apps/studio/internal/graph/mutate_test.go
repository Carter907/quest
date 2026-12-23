package graph

import (
	"os"
	"path/filepath"
	"testing"
)

func TestCreateWorkspaceAndUpdateManifest(t *testing.T) {
	parent := t.TempDir()

	// Invalid manifest blocks creation with zero disk side effects.
	badInput := DefaultManifestInput("", "No title")
	res, err := CreateWorkspace(parent, "bad-graph", badInput)
	if err != nil {
		t.Fatalf("CreateWorkspace returned unexpected err: %v", err)
	}
	if res.Saved || res.Validation.Valid {
		t.Fatalf("expected invalid workspace creation to be blocked: %+v", res)
	}
	if _, statErr := os.Stat(filepath.Join(parent, "bad-graph")); !os.IsNotExist(statErr) {
		t.Fatal("expected blocked CreateWorkspace not to create directory on disk")
	}

	// Valid creation writes manifest.yaml with standard defaults.
	goodInput := DefaultManifestInput("Systems Programming", "Core systems topics")
	res, err = CreateWorkspace(parent, "systems-graph", goodInput)
	if err != nil {
		t.Fatalf("CreateWorkspace failed: %v", err)
	}
	if !res.Saved || !res.Validation.Valid {
		t.Fatalf("expected successful creation, got: %+v", res)
	}
	dirPath := res.DirPath
	if _, statErr := os.Stat(filepath.Join(dirPath, "manifest.yaml")); statErr != nil {
		t.Fatalf("expected manifest.yaml on disk: %v", statErr)
	}

	// Duplicate directory creation is blocked.
	dupRes, err := CreateWorkspace(parent, "systems-graph", goodInput)
	if err != nil {
		t.Fatalf("CreateWorkspace duplicate returned err: %v", err)
	}
	if dupRes.Saved || !hasIssueCode(dupRes.Validation, "workspace_already_exists") {
		t.Fatalf("expected workspace_already_exists block, got: %+v", dupRes)
	}

	// Add a definition guide, then verify UpdateManifest blocks removing "definition" scope.
	gRes, err := CreateGuide(dirPath, CreateGuideRequest{
		ID:         "pointers",
		FolderPath: "01_Memory",
		Scope:      "definition",
		Body:       "# Pointers\n\nStore memory addresses.",
		Tags:       []string{"memory"},
	})
	if err != nil || !gRes.Saved {
		t.Fatalf("CreateGuide failed: res=%+v err=%v", gRes, err)
	}

	badUpdate := goodInput
	badUpdate.Scopes = []string{"description", "explanation"} // removes definition
	uRes, err := UpdateManifest(dirPath, badUpdate)
	if err != nil {
		t.Fatalf("UpdateManifest returned err: %v", err)
	}
	if uRes.Saved || !hasIssueCode(uRes.Validation, "guide_unknown_scope") {
		t.Fatalf("expected UpdateManifest to block removing in-use scope, got: %+v", uRes)
	}

	// Valid manifest update adds a tour and preserves manifest.yaml.
	goodUpdate := goodInput
	goodUpdate.Tours = []TourDTO{{Name: "Memory Tour", Guides: []string{"pointers"}}}
	uRes, err = UpdateManifest(dirPath, goodUpdate)
	if err != nil || !uRes.Saved {
		t.Fatalf("UpdateManifest valid update failed: res=%+v err=%v", uRes, err)
	}

	loaded, err := Load(dirPath)
	if err != nil {
		t.Fatalf("Load failed: %v", err)
	}
	if loaded.ManifestFile != "manifest.yaml" || len(loaded.Tours) != 1 || loaded.Tours[0].Name != "Memory Tour" {
		t.Fatalf("unexpected loaded manifest: %+v", loaded)
	}
}

func TestUpdateManifestPreservesQstYamlFilename(t *testing.T) {
	dir := t.TempDir()
	qstYAML := `title: Legacy Name
scopes: [definition]
adherences: [strict]
`
	if err := os.WriteFile(filepath.Join(dir, "qst.yaml"), []byte(qstYAML), 0644); err != nil {
		t.Fatal(err)
	}

	res, err := UpdateManifest(dir, ManifestInputDTO{
		Title:      "Updated Name",
		Scopes:     []string{"definition"},
		Adherences: []string{"strict"},
	})
	if err != nil || !res.Saved {
		t.Fatalf("UpdateManifest failed: res=%+v err=%v", res, err)
	}

	if _, err := os.Stat(filepath.Join(dir, "manifest.yaml")); !os.IsNotExist(err) {
		t.Fatal("expected UpdateManifest not to create manifest.yaml when qst.yaml exists")
	}
	loaded, err := Load(dir)
	if err != nil || loaded.ManifestFile != "qst.yaml" || loaded.Title != "Updated Name" {
		t.Fatalf("unexpected reloaded manifest: %+v err=%v", loaded, err)
	}
}

func TestGuideCreateSaveAtomicAndMove(t *testing.T) {
	parent := t.TempDir()
	wsRes, err := CreateWorkspace(parent, "atomic-test", DefaultManifestInput("Atomic", ""))
	if err != nil || !wsRes.Saved {
		t.Fatalf("CreateWorkspace failed: %+v %v", wsRes, err)
	}
	dir := wsRes.DirPath

	// 1. Create leaf definition guide.
	defRes, err := CreateGuide(dir, CreateGuideRequest{
		ID:         "variables",
		FolderPath: "01_Basics",
		Scope:      "definition",
		Body:       "# Variables\n\nNamed storage.",
		Tags:       []string{"core"},
	})
	if err != nil || !defRes.Saved || defRes.Guide == nil {
		t.Fatalf("CreateGuide leaf failed: %+v %v", defRes, err)
	}
	if defRes.Guide.LineCount != 3 || defRes.Guide.FolderPath != "01_Basics" {
		t.Fatalf("unexpected created guide metadata: %+v", defRes.Guide)
	}

	// 2. Case-insensitive duplicate ID across another folder is blocked.
	dupRes, err := CreateGuide(dir, CreateGuideRequest{
		ID:         "Variables",
		FolderPath: "02_Other",
		Scope:      "definition",
		Body:       "Dup",
	})
	if err != nil || dupRes.Saved || !hasIssueCode(dupRes.Validation, "duplicate_guide_id") {
		t.Fatalf("expected duplicate_guide_id block, got: %+v err=%v", dupRes, err)
	}

	// 3. Creating non-leaf guide without sub_guides succeeds permissively and reports the validation issue.
	noSubRes, err := CreateGuide(dir, CreateGuideRequest{
		ID:    "memory_model",
		Scope: "description",
		Body:  "# Memory Model\n\nLine 3\nLine 4",
	})
	if err != nil || !noSubRes.Saved || !hasIssueCode(noSubRes.Validation, "missing_required_subguides") {
		t.Fatalf("expected permissive CreateGuide with missing_required_subguides issue, got: %+v err=%v", noSubRes, err)
	}
	if _, statErr := os.Stat(filepath.Join(dir, "memory_model.md")); statErr != nil {
		t.Fatalf("expected created guide file on disk: %v", statErr)
	}

	// 4. Adding valid sub_guides clears the missing_required_subguides error.
	descRes, err := SaveGuide(dir, SaveGuideRequest{
		ID:    "memory_model",
		Scope: "description",
		Body:  "# Memory Model\n\nLine 3\nLine 4",
		SubGuides: []SubGuideDTO{
			{Guide: "variables", Adherence: "strict", Segment: "1-4"},
		},
	})
	if err != nil || !descRes.Saved || !descRes.Validation.Valid {
		t.Fatalf("SaveGuide adding sub_guides failed: %+v err=%v", descRes, err)
	}

	// 5. Shrinking body without updating segment saves permissively and surfaces subguide_segment_out_of_bounds.
	outOfBoundsSave, err := SaveGuide(dir, SaveGuideRequest{
		ID:    "memory_model",
		Scope: "description",
		Body:  "# Memory Model\nShort",
		SubGuides: []SubGuideDTO{
			{Guide: "variables", Adherence: "strict", Segment: "1-4"},
		},
	})
	if err != nil || !outOfBoundsSave.Saved || !hasIssueCode(outOfBoundsSave.Validation, "subguide_segment_out_of_bounds") {
		t.Fatalf("expected permissive save with subguide_segment_out_of_bounds issue, got: %+v err=%v", outOfBoundsSave, err)
	}
	onDisk, err := GetGuide(dir, "memory_model")
	if err != nil || onDisk.LineCount != 2 {
		t.Fatalf("expected disk guide to reflect saved 2-line body, got: %+v err=%v", onDisk, err)
	}

	// 6. Updating body AND segment together clears the validation error.
	goodSave, err := SaveGuide(dir, SaveGuideRequest{
		ID:    "memory_model",
		Scope: "description",
		Body:  "# Memory Model\nShort",
		SubGuides: []SubGuideDTO{
			{Guide: "variables", Adherence: "strict", Segment: "1-2"},
		},
	})
	if err != nil || !goodSave.Saved || !goodSave.Validation.Valid || goodSave.Guide.LineCount != 2 {
		t.Fatalf("expected body+segment save to succeed cleanly, got: %+v err=%v", goodSave, err)
	}

	// 7. Raw mode with broken YAML frontmatter or unclosed delimiter saves permissively and reloads via tolerant parser.
	badRaw, err := SaveGuide(dir, SaveGuideRequest{
		ID:         "variables",
		RawMode:    true,
		RawContent: "---\nscope: [unclosed\n---\nBody\n",
	})
	if err != nil || !badRaw.Saved || badRaw.Guide == nil || badRaw.Guide.ParseError == "" || !hasIssueCode(badRaw.Validation, "guide_frontmatter_parse") {
		t.Fatalf("expected permissive raw save with guide_frontmatter_parse issue, got: %+v err=%v", badRaw, err)
	}
	unclosedRaw, err := SaveGuide(dir, SaveGuideRequest{
		ID:         "variables",
		RawMode:    true,
		RawContent: "---\nscope: definition\n# Missing closing delimiter\n",
	})
	if err != nil || !unclosedRaw.Saved || unclosedRaw.Guide == nil || unclosedRaw.Guide.ParseError == "" || !hasIssueCode(unclosedRaw.Validation, "guide_frontmatter_parse") {
		t.Fatalf("expected permissive raw save with unclosed frontmatter issue, got: %+v err=%v", unclosedRaw, err)
	}

	// Body containing a Markdown horizontal rule '---' round-trips cleanly.
	hrSave, err := SaveGuide(dir, SaveGuideRequest{
		ID:    "variables",
		Scope: "definition",
		Body:  "# Variables\n\n---\n\nAfter rule.",
	})
	if err != nil || !hrSave.Saved || hrSave.Guide.LineCount != 5 {
		t.Fatalf("expected horizontal rule body to round-trip (5 lines), got: %+v err=%v", hrSave, err)
	}

	// 8. MoveGuide relocates file into a new folder while keeping ID intact.
	moveRes, err := MoveGuide(dir, "memory_model", "02_Intermediate")
	if err != nil || !moveRes.Saved || moveRes.Guide.FolderPath != "02_Intermediate" {
		t.Fatalf("MoveGuide failed: %+v err=%v", moveRes, err)
	}
	if _, err := os.Stat(filepath.Join(dir, "02_Intermediate", "memory_model.md")); err != nil {
		t.Fatalf("expected moved file at 02_Intermediate/memory_model.md: %v", err)
	}
	folders, err := ListFolders(dir)
	if err != nil || len(folders) != 2 || folders[0] != "01_Basics" || folders[1] != "02_Intermediate" {
		t.Fatalf("unexpected ListFolders: %+v err=%v", folders, err)
	}
}

func TestMissingFrontmatterIncrementalRepair(t *testing.T) {
	parent := t.TempDir()
	wsRes, err := CreateWorkspace(parent, "repair-test", DefaultManifestInput("Repair Graph", "Incremental fix"))
	if err != nil || !wsRes.Saved {
		t.Fatalf("CreateWorkspace failed: %+v %v", wsRes, err)
	}
	dir := wsRes.DirPath

	// Drop two plain markdown files with no frontmatter at all.
	if err := os.WriteFile(filepath.Join(dir, "plain_a.md"), []byte("# Plain A\n\nSome content.\n"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "plain_b.md"), []byte("# Plain B\n\nMore content.\n"), 0644); err != nil {
		t.Fatal(err)
	}

	// Workspace loads cleanly and surfaces HasFrontmatter=false.
	loaded, err := Load(dir)
	if err != nil || len(loaded.Guides) != 2 {
		t.Fatalf("Load failed: %+v err=%v", loaded, err)
	}
	detailA, err := GetGuide(dir, "plain_a")
	if err != nil || detailA.HasFrontmatter || detailA.Scope != "" || detailA.ParseError != "" {
		t.Fatalf("unexpected detailA: %+v err=%v", detailA, err)
	}

	// 1. Saving plain_a WITHOUT setting its scope succeeds permissively and reports guide_missing_scope.
	incompleteA, err := SaveGuide(dir, SaveGuideRequest{
		ID:    "plain_a",
		Scope: "",
		Body:  "# Plain A\n\nUpdated body.",
	})
	if err != nil || !incompleteA.Saved || !hasIssueCode(incompleteA.Validation, "guide_missing_scope") {
		t.Fatalf("expected permissive save without scope to succeed and report guide_missing_scope: %+v err=%v", incompleteA, err)
	}

	// 2. Saving plain_a WITH a valid scope succeeds despite plain_b still missing frontmatter.
	savedA, err := SaveGuide(dir, SaveGuideRequest{
		ID:    "plain_a",
		Scope: "definition",
		Body:  detailA.Body,
	})
	if err != nil || !savedA.Saved || savedA.Guide == nil || !savedA.Guide.HasFrontmatter {
		t.Fatalf("expected plain_a save to succeed: %+v err=%v", savedA, err)
	}
	if savedA.Validation.Valid || savedA.Validation.ErrorCount != 1 {
		t.Fatalf("expected full post-save validation to still report plain_b error, got: %+v", savedA.Validation)
	}

	// 3. Creating a new valid parent guide succeeds even while plain_b is still missing frontmatter.
	parentRes, err := CreateGuide(dir, CreateGuideRequest{
		ID:    "overview_p",
		Scope: "description",
		Body:  "# Overview\n\nLinks plain_a.",
		SubGuides: []SubGuideDTO{
			{Guide: "plain_a", Adherence: "strict", Segment: "1-3"},
		},
	})
	if err != nil || !parentRes.Saved {
		t.Fatalf("expected CreateGuide to succeed despite unrelated plain_b error: %+v err=%v", parentRes, err)
	}

	// 4. Changing plain_a's scope to description saves permissively and surfaces subguide_scope_level in validation.
	regressRes, err := SaveGuide(dir, SaveGuideRequest{
		ID:    "plain_a",
		Scope: "description",
		Body:  detailA.Body,
		SubGuides: []SubGuideDTO{
			{Guide: "plain_b", Adherence: "strict", Segment: "1-3"},
		},
	})
	if err != nil || !regressRes.Saved {
		t.Fatalf("expected permissive guide save to succeed: %+v err=%v", regressRes, err)
	}
	if !hasIssueCode(regressRes.Validation, "subguide_scope_level") {
		t.Fatalf("expected subguide_scope_level validation error, got: %+v", regressRes.Validation)
	}
	// Restore plain_a to definition before testing UpdateManifest strictness below.
	if restoreRes, err := SaveGuide(dir, SaveGuideRequest{
		ID:    "plain_a",
		Scope: "definition",
		Body:  detailA.Body,
	}); err != nil || !restoreRes.Saved {
		t.Fatalf("failed to restore plain_a: %+v err=%v", restoreRes, err)
	}

	// 5. UpdateManifest allows unrelated title update while plain_b is broken, but still blocks removing "definition".
	updOK, err := UpdateManifest(dir, ManifestInputDTO{
		Title:            "Repair Graph Renamed",
		Description:      "Incremental fix",
		Scopes:           []string{"definition", "description", "explanation", "lesson"},
		Adherences:       []string{"strict", "detailed", "introductory", "vague"},
		RequireSubguides: true,
	})
	if err != nil || !updOK.Saved {
		t.Fatalf("expected UpdateManifest title edit to succeed despite plain_b: %+v err=%v", updOK, err)
	}
	updBad, err := UpdateManifest(dir, ManifestInputDTO{
		Title:            "Repair Graph Renamed",
		Scopes:           []string{"description", "explanation"},
		Adherences:       []string{"strict", "detailed"},
		RequireSubguides: true,
	})
	if err != nil || updBad.Saved || !hasIssueCode(updBad.Validation, "guide_unknown_scope") {
		t.Fatalf("expected UpdateManifest removing in-use scope to block: %+v err=%v", updBad, err)
	}

	// 6. Fixing plain_b finishes the incremental repair and brings the whole graph to Valid=true.
	savedB, err := SaveGuide(dir, SaveGuideRequest{
		ID:    "plain_b",
		Scope: "definition",
		Body:  "# Plain B\n\nMore content.",
	})
	if err != nil || !savedB.Saved || !savedB.Validation.Valid || savedB.Validation.ErrorCount != 0 {
		t.Fatalf("expected plain_b save to make entire graph valid: %+v err=%v", savedB, err)
	}
}

func TestMalformedFrontmatterTolerantLoadAndRawRecovery(t *testing.T) {
	parent := t.TempDir()
	wsRes, err := CreateWorkspace(parent, "malformed-test", DefaultManifestInput("Malformed Graph", ""))
	if err != nil || !wsRes.Saved {
		t.Fatalf("CreateWorkspace failed: %+v %v", wsRes, err)
	}
	dir := wsRes.DirPath

	// Create one valid guide and one guide with broken YAML frontmatter.
	if _, err := CreateGuide(dir, CreateGuideRequest{
		ID:    "good_guide",
		Scope: "definition",
		Body:  "# Good\n\nValid guide.",
	}); err != nil {
		t.Fatal(err)
	}

	brokenRaw := "---\nscope: [broken\n---\n# Broken Guide\n\nFix me.\n"
	if err := os.WriteFile(filepath.Join(dir, "broken_guide.md"), []byte(brokenRaw), 0644); err != nil {
		t.Fatal(err)
	}

	// 1. Load succeeds instead of aborting the whole workspace.
	loaded, err := Load(dir)
	if err != nil {
		t.Fatalf("expected Load to succeed tolerantly with malformed frontmatter, got err=%v", err)
	}
	if len(loaded.Guides) != 2 {
		t.Fatalf("expected 2 guides in loaded graph, got %d", len(loaded.Guides))
	}

	// 2. GetGuide returns the raw content and ParseError.
	brokenDetail, err := GetGuide(dir, "broken_guide")
	if err != nil || brokenDetail.ParseError == "" || brokenDetail.RawContent != brokenRaw {
		t.Fatalf("unexpected brokenDetail: %+v err=%v", brokenDetail, err)
	}

	// 3. Validate reports guide_frontmatter_parse without duplicate guide_missing_scope.
	val, err := Validate(dir)
	if err != nil {
		t.Fatalf("Validate failed: %v", err)
	}
	if val.Valid || !hasIssueCode(*val, "guide_frontmatter_parse") {
		t.Fatalf("expected guide_frontmatter_parse error: %+v", val)
	}
	if hasIssueCode(*val, "guide_missing_scope") {
		t.Fatalf("did not expect duplicate guide_missing_scope for unparseable YAML: %+v", val)
	}

	// 4. MoveGuide still works on a guide with broken frontmatter.
	moveRes, err := MoveGuide(dir, "broken_guide", "01_Broken")
	if err != nil || !moveRes.Saved || moveRes.Guide == nil || moveRes.Guide.FolderPath != "01_Broken" {
		t.Fatalf("expected MoveGuide on broken guide to succeed: %+v err=%v", moveRes, err)
	}

	// 5. Repair via SaveGuide(RawMode: true) clears ParseError and validates the workspace.
	fixedRaw := "---\nscope: definition\nprerequisites: []\n---\n# Broken Guide\n\nFixed!\n"
	saveRes, err := SaveGuide(dir, SaveGuideRequest{
		ID:         "broken_guide",
		RawMode:    true,
		RawContent: fixedRaw,
	})
	if err != nil || !saveRes.Saved || !saveRes.Validation.Valid || saveRes.Guide == nil {
		t.Fatalf("expected raw recovery save to succeed: %+v err=%v", saveRes, err)
	}
	if saveRes.Guide.ParseError != "" || !saveRes.Guide.HasFrontmatter || saveRes.Guide.Scope != "definition" {
		t.Fatalf("unexpected repaired guide metadata: %+v", saveRes.Guide)
	}
}
