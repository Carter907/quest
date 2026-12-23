package graph

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func hasIssueCode(res ValidationResultDTO, code string) bool {
	for _, iss := range res.Issues {
		if iss.Code == code {
			return true
		}
	}
	return false
}

func makeTestManifest() *GraphDTO {
	return &GraphDTO{
		Title:            "Test Graph",
		Description:      "Unit test graph",
		Scopes:           []string{"definition", "description", "explanation", "lesson"},
		Adherences:       []string{"strict", "detailed", "introductory", "vague"},
		RelaxedSubguides: false,
		StrictCoverage:   false,
		RequireSubguides: true,
		Tours:            []TourDTO{},
	}
}

func makeGuide(id, scope, body string, prereqs []string, subGuides []SubGuideDTO) GuideDetailDTO {
	if prereqs == nil {
		prereqs = []string{}
	}
	if subGuides == nil {
		subGuides = []SubGuideDTO{}
	}
	return GuideDetailDTO{
		ID:            id,
		Scope:         scope,
		Body:          body,
		LineCount:     countBodyLines(body),
		Prerequisites: prereqs,
		SubGuides:     subGuides,
		Tags:          []string{},
	}
}

func TestValidateGuideID(t *testing.T) {
	valid := []string{"variables", "01_Basics", "Pointer Arithmetic", "c-style_arrays", "intro-1"}
	for _, id := range valid {
		if err := ValidateGuideID(id); err != nil {
			t.Errorf("expected %q to be valid, got: %v", id, err)
		}
	}

	invalid := []string{
		"", "   ", " leading", "trailing ", ".", "..", ".hidden", "trail.",
		"foo.md", "foo:bar", "a?b", "a*b", "a<b", "a>b", "a|b", "a/b", `a\b`, `a"b`,
		"CON", "nul", "COM1", "LPT9", "bad\x01char",
	}
	for _, id := range invalid {
		if err := ValidateGuideID(id); err == nil {
			t.Errorf("expected %q to be rejected", id)
		}
	}
}

func TestValidateFolderPath(t *testing.T) {
	cases := []struct {
		in      string
		want    string
		wantErr bool
	}{
		{"", "", false},
		{".", "", false},
		{"/", "", false},
		{"guides", "guides", false},
		{"01_Fundamentals/Sub", "01_Fundamentals/Sub", false},
		{`01_Fundamentals\Sub`, "01_Fundamentals/Sub", false},
		{"/absolute/path", "", true},
		{"../escape", "", true},
		{"a/../b", "", true},
		{".hidden/dir", "", true},
		{"quizzes", "", true},
		{"quizzes/sub", "", true},
		{"curriculums", "", true},
		{"public", "", true},
		{"node_modules", "", true},
		{"bad:dir", "", true},
	}

	for _, tc := range cases {
		got, err := ValidateFolderPath(tc.in)
		if tc.wantErr {
			if err == nil {
				t.Errorf("ValidateFolderPath(%q): expected error, got %q", tc.in, got)
			}
			continue
		}
		if err != nil {
			t.Errorf("ValidateFolderPath(%q): unexpected error: %v", tc.in, err)
		}
		if got != tc.want {
			t.Errorf("ValidateFolderPath(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestParseStrictSegment(t *testing.T) {
	s, e, err := ParseStrictSegment("2-5")
	if err != nil || s != 2 || e != 5 {
		t.Fatalf("ParseStrictSegment(2-5) = (%d,%d,%v), want (2,5,nil)", s, e, err)
	}
	s, e, err = ParseStrictSegment("1-1")
	if err != nil || s != 1 || e != 1 {
		t.Fatalf("ParseStrictSegment(1-1) = (%d,%d,%v), want (1,1,nil)", s, e, err)
	}

	for _, bad := range []string{"", "5", "0-2", "5-2", "1-2-3", "a-b", "-1-3"} {
		if _, _, err := ParseStrictSegment(bad); err == nil {
			t.Errorf("ParseStrictSegment(%q): expected error", bad)
		}
	}
}

func TestValidateSnapshotValidMultiTierGraph(t *testing.T) {
	m := makeTestManifest()
	m.Tours = []TourDTO{{Name: "Foundations", Guides: []string{"def_a", "def_b", "desc_1", "expl_1"}}}

	guides := map[string]GuideDetailDTO{
		"def_a": makeGuide("def_a", "definition", "# Def A\nLine 2", nil, nil),
		"def_b": makeGuide("def_b", "definition", "# Def B\nLine 2", []string{"def_a"}, nil),
		"desc_1": makeGuide("desc_1", "description", "# Desc 1\nLine 2\nLine 3\nLine 4", nil, []SubGuideDTO{
			{Guide: "def_a", Adherence: "strict", Segment: "1-2"},
			{Guide: "def_b", Adherence: "detailed", Segment: "3-4"},
		}),
		"expl_1": makeGuide("expl_1", "explanation", "# Expl 1\nLine 2", nil, []SubGuideDTO{
			{Guide: "desc_1", Adherence: "introductory", Segment: "1-2"},
		}),
	}

	res := ValidateSnapshot(m, guides, nil)
	if !res.Valid || res.ErrorCount != 0 || res.WarningCount != 0 {
		t.Fatalf("expected completely valid graph with 0 warnings, got: %+v", res)
	}
}

func TestValidateSnapshotManifestErrors(t *testing.T) {
	m := &GraphDTO{
		Title:      "   ",
		Scopes:     []string{"definition", "definition", ""},
		Adherences: []string{},
		Tours: []TourDTO{
			{Name: "", Guides: []string{"missing_guide"}},
			{Name: "Dup", Guides: []string{}},
			{Name: "Dup", Guides: []string{}},
		},
	}

	res := ValidateSnapshot(m, map[string]GuideDetailDTO{}, nil)
	if res.Valid {
		t.Fatal("expected manifest validation errors")
	}
	for _, code := range []string{
		"manifest_empty_title",
		"manifest_duplicate_scope",
		"manifest_blank_scope",
		"manifest_empty_adherences",
		"tour_empty_name",
		"tour_duplicate_name",
		"tour_missing_guide",
	} {
		if !hasIssueCode(res, code) {
			t.Errorf("expected issue code %q in %+v", code, res.Issues)
		}
	}
}

func TestValidateSnapshotPrerequisiteRules(t *testing.T) {
	m := makeTestManifest()
	m.RequireSubguides = false

	guides := map[string]GuideDetailDTO{
		"a": makeGuide("a", "definition", "A", []string{"b", "a", "missing", "b"}, nil),
		"b": makeGuide("b", "definition", "B", []string{"a", "parent"}, nil),
		"parent": makeGuide("parent", "description", "Line 1\nLine 2", nil, []SubGuideDTO{
			{Guide: "b", Adherence: "strict", Segment: "1-1"},
		}),
	}

	res := ValidateSnapshot(m, guides, nil)
	if res.Valid {
		t.Fatal("expected prerequisite validation errors")
	}
	for _, code := range []string{
		"prereq_self_loop",
		"prereq_duplicate",
		"prereq_missing_target",
		"prereq_parent_reference",
		"prereq_scope_mismatch",
		"prereq_cycle",
	} {
		if !hasIssueCode(res, code) {
			t.Errorf("expected issue code %q in %+v", code, res.Issues)
		}
	}
}

func TestValidateSnapshotSubGuideAndStrictnessRules(t *testing.T) {
	// 1. Leaf with subguides, non-leaf missing required subguides, strict N-1 violation,
	// unknown adherence, out-of-bounds segment, overlapping segments.
	m := makeTestManifest()
	guides := map[string]GuideDetailDTO{
		"def_a": makeGuide("def_a", "definition", "Line 1", nil, []SubGuideDTO{
			{Guide: "def_b", Adherence: "strict", Segment: "1-1"},
		}),
		"def_b":  makeGuide("def_b", "definition", "Line 1", nil, nil),
		"desc_1": makeGuide("desc_1", "description", "Line 1", nil, nil),
		"expl_1": makeGuide("expl_1", "explanation", "L1\nL2\nL3", nil, []SubGuideDTO{
			{Guide: "def_b", Adherence: "bogus", Segment: "1-2"},
			{Guide: "desc_1", Adherence: "strict", Segment: "2-3"},
			{Guide: "desc_1", Adherence: "strict", Segment: "3-5"},
		}),
	}

	res := ValidateSnapshot(m, guides, nil)
	if res.Valid {
		t.Fatal("expected sub_guide validation errors")
	}
	for _, code := range []string{
		"leaf_has_subguides",
		"missing_required_subguides",
		"subguide_scope_level",
		"subguide_unknown_adherence",
		"subguide_segment_overlap",
		"subguide_segment_out_of_bounds",
	} {
		if !hasIssueCode(res, code) {
			t.Errorf("expected issue code %q in %+v", code, res.Issues)
		}
	}

	// 2. Relaxed subguides allows explanation -> definition, but still blocks explanation -> explanation/lesson.
	mRelaxed := makeTestManifest()
	mRelaxed.RelaxedSubguides = true
	mRelaxed.RequireSubguides = false
	relaxedGuides := map[string]GuideDetailDTO{
		"def_a": makeGuide("def_a", "definition", "L1", nil, nil),
		"expl_1": makeGuide("expl_1", "explanation", "L1", nil, []SubGuideDTO{
			{Guide: "def_a", Adherence: "strict", Segment: "1-1"},
		}),
	}
	resRelaxed := ValidateSnapshot(mRelaxed, relaxedGuides, nil)
	if !resRelaxed.Valid {
		t.Fatalf("expected relaxed subguide explanation -> definition to be valid, got: %+v", resRelaxed.Issues)
	}

	// 3. Strict coverage catches uncovered lines and passes when covered.
	mStrict := makeTestManifest()
	mStrict.StrictCoverage = true
	strictGuides := map[string]GuideDetailDTO{
		"def_a": makeGuide("def_a", "definition", "L1", nil, nil),
		"desc_1": makeGuide("desc_1", "description", "L1\nL2\nL3\nL4", nil, []SubGuideDTO{
			{Guide: "def_a", Adherence: "strict", Segment: "1-2"},
		}),
	}
	resStrict := ValidateSnapshot(mStrict, strictGuides, nil)
	if resStrict.Valid || !hasIssueCode(resStrict, "strict_coverage_uncovered") {
		t.Fatalf("expected strict_coverage_uncovered, got: %+v", resStrict.Issues)
	}
	if !strings.Contains(resStrict.Issues[0].Message, "3-4") {
		t.Fatalf("expected uncovered range 3-4 in message, got: %s", resStrict.Issues[0].Message)
	}

	strictGuides["desc_1"] = makeGuide("desc_1", "description", "L1\nL2\nL3\nL4", nil, []SubGuideDTO{
		{Guide: "def_a", Adherence: "strict", Segment: "1-4"},
	})
	resStrictOK := ValidateSnapshot(mStrict, strictGuides, nil)
	if !resStrictOK.Valid {
		t.Fatalf("expected strict coverage to pass when all lines covered, got: %+v", resStrictOK.Issues)
	}
}

func TestValidateDiskDetectsDuplicateBasenamesAndOrphans(t *testing.T) {
	dir := t.TempDir()
	manifest := `title: Disk Test
scopes:
  - definition
adherences:
  - strict
require_subguides: false
`
	if err := os.WriteFile(filepath.Join(dir, "manifest.yaml"), []byte(manifest), 0644); err != nil {
		t.Fatal(err)
	}
	_ = os.MkdirAll(filepath.Join(dir, "mod1"), 0755)
	_ = os.MkdirAll(filepath.Join(dir, "mod2"), 0755)

	gContent := "---\nscope: definition\nprerequisites: []\n---\n# Guide\n"
	_ = os.WriteFile(filepath.Join(dir, "mod1", "Shared.md"), []byte(gContent), 0644)
	_ = os.WriteFile(filepath.Join(dir, "mod2", "shared.md"), []byte(gContent), 0644)
	_ = os.WriteFile(filepath.Join(dir, "mod1", "orphan.md"), []byte(gContent), 0644)

	res, err := Validate(dir)
	if err != nil {
		t.Fatalf("Validate failed: %v", err)
	}
	if res.Valid || !hasIssueCode(*res, "duplicate_guide_id") {
		t.Fatalf("expected duplicate_guide_id error, got: %+v", res)
	}
	if !hasIssueCode(*res, "orphan_guide") {
		t.Fatalf("expected orphan_guide warning, got: %+v", res)
	}
}

func TestComputeStats(t *testing.T) {
	m := makeTestManifest()
	m.Tours = []TourDTO{{Name: "T1", Guides: []string{"def_a"}}}

	guides := map[string]GuideDetailDTO{
		"def_a":  makeGuide("def_a", "definition", "A", nil, nil),
		"def_b":  makeGuide("def_b", "definition", "B", []string{"def_a"}, nil),
		"def_c":  makeGuide("def_c", "definition", "C", []string{"def_b"}, nil),
		"orphan": makeGuide("orphan", "definition", "O", nil, nil),
		"desc_1": makeGuide("desc_1", "description", "L1", nil, []SubGuideDTO{
			{Guide: "def_b", Adherence: "strict", Segment: "1-1"},
		}),
		"expl_1": makeGuide("expl_1", "explanation", "L1", nil, []SubGuideDTO{
			{Guide: "desc_1", Adherence: "strict", Segment: "1-1"},
		}),
	}

	stats := ComputeStats(m, guides)
	if stats.TotalGuides != 6 {
		t.Errorf("TotalGuides = %d, want 6", stats.TotalGuides)
	}
	if stats.TotalPrereqEdges != 2 {
		t.Errorf("TotalPrereqEdges = %d, want 2", stats.TotalPrereqEdges)
	}
	if stats.TotalSubGuideEdges != 2 {
		t.Errorf("TotalSubGuideEdges = %d, want 2", stats.TotalSubGuideEdges)
	}
	if stats.MaxPrereqDepth != 2 {
		t.Errorf("MaxPrereqDepth = %d, want 2", stats.MaxPrereqDepth)
	}
	if stats.MaxHierarchyDepth != 2 {
		t.Errorf("MaxHierarchyDepth = %d, want 2", stats.MaxHierarchyDepth)
	}
	if stats.ScopeDistribution["definition"] != 4 || stats.ScopeDistribution["lesson"] != 0 {
		t.Errorf("unexpected ScopeDistribution: %+v", stats.ScopeDistribution)
	}
	if len(stats.OrphanGuideIDs) != 1 || stats.OrphanGuideIDs[0] != "orphan" {
		t.Errorf("OrphanGuideIDs = %+v, want [orphan]", stats.OrphanGuideIDs)
	}
	if stats.TourCount != 1 {
		t.Errorf("TourCount = %d, want 1", stats.TourCount)
	}
}
