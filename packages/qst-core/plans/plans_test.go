package plans

import (
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/revision"
)

func writePlan(t *testing.T, dir string, name string, content string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func input(guides ...string) Input {
	return Input{Name: "course", Description: "A course", Guides: guides, Text: "# Plan\n\n- [ ] Limit"}
}

// must stops the test if saving, reading or approving a plan fails.
func must(t *testing.T) func(*Plan, error) *Plan {
	return func(plan *Plan, err error) *Plan {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		return plan
	}
}

// wantApproved checks which of the guides Limit, Slope and Series could be created.
func wantApproved(t *testing.T, dir string, want ...string) {
	t.Helper()
	got := []string{}
	for _, id := range []string{"Limit", "Slope", "Series"} {
		if err := CheckApproved(dir, id); err == nil {
			got = append(got, id)
		} else if !errors.Is(err, ErrNotApproved) {
			t.Fatal(err)
		}
	}
	if !reflect.DeepEqual(got, append([]string{}, want...)) {
		t.Errorf("approved guides are %q, want %q", got, want)
	}
}

func TestApprovalFollowsGuideNames(t *testing.T) {
	dir := t.TempDir()
	wantApproved(t, dir)
	plan := must(t)(Save(dir, input("Limit", "Slope")))
	wantApproved(t, dir)
	plan = must(t)(Approve(dir, "course", plan.Revision))
	wantApproved(t, dir, "Limit", "Slope")
	if plan.ApprovedOn == "" || plan.Text != input().Text || plan.Description != "A course" {
		t.Errorf("approving changed the plan: %+v", plan)
	}

	// Ticking off progress keeps the approval.
	next := input("Limit", "Slope")
	next.Text, next.BaseRevision = "# Plan\n\n- [x] Limit", plan.Revision
	plan = must(t)(Save(dir, next))
	wantApproved(t, dir, "Limit", "Slope")

	// A guide that is added needs its own approval, and one that is taken out loses it.
	next = input("Limit", "Series")
	next.BaseRevision = plan.Revision
	plan = must(t)(Save(dir, next))
	wantApproved(t, dir, "Limit")
	if !reflect.DeepEqual(plan.NeedsApproval, []string{"Series"}) {
		t.Errorf("needs approval: %q", plan.NeedsApproval)
	}
	next = input("Limit", "Slope", "Series")
	next.BaseRevision = plan.Revision
	plan = must(t)(Save(dir, next))
	wantApproved(t, dir, "Limit")

	must(t)(Approve(dir, "course", plan.Revision))
	wantApproved(t, dir, "Limit", "Slope", "Series")
}

func TestApproveNeedsTheVersionTheUserSaw(t *testing.T) {
	dir := t.TempDir()
	seen := must(t)(Save(dir, input("Limit")))
	next := input("Limit", "Slope")
	next.BaseRevision = seen.Revision
	must(t)(Save(dir, next))
	if _, err := Approve(dir, "course", seen.Revision); !errors.Is(err, revision.ErrChanged) {
		t.Errorf("approving an older version: got error %v", err)
	}
	if _, err := Approve(dir, "course", ""); err == nil {
		t.Error("expected an error without a revision")
	}
	wantApproved(t, dir)
}

// The plans written before this feature have no frontmatter, and say in their text that they are approved.
func TestExistingPlan(t *testing.T) {
	dir := t.TempDir()
	text := "# Plan\n\n- **Status:** approved 2026-12-28.\n\n| Guide |\n|---|\n| Limit |"
	writePlan(t, dir, "course.md", text+"\n")
	writePlan(t, dir, StyleGuideName+".md", "---\nguides: [Limit]\napproved_guides: [Limit]\n---\nBe brief.")
	wantApproved(t, dir)
	old := must(t)(Read(dir, "course"))
	if _, err := Approve(dir, "course", old.Revision); err == nil {
		t.Error("expected an error for a plan that lists no guides")
	}

	next := input("Limit")
	next.Text, next.BaseRevision = old.Text, old.Revision
	plan := must(t)(Save(dir, next))
	must(t)(Approve(dir, "course", plan.Revision))
	wantApproved(t, dir, "Limit")
	data, err := os.ReadFile(filepath.Join(dir, "course.md"))
	if err != nil || !strings.HasSuffix(string(data), "---\n\n"+text+"\n") {
		t.Errorf("the plan's text changed: %q, %v", data, err)
	}
}

func TestUnusablePlansApproveNothing(t *testing.T) {
	for name, content := range map[string]string{
		"approved but not listed": "---\napproved_guides: [Limit]\n---\nx",
		"broken frontmatter":      "---\nguides: [Limit]\napproved_guides: [Limit\n---\nx",
		"named in the text only":  "guides: [Limit]\napproved_guides: [Limit]\n",
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			writePlan(t, dir, "course.md", content)
			wantApproved(t, dir)
			// A usable plan beside it still counts.
			writePlan(t, dir, "other.md", "---\nguides: [Slope]\napproved_guides: [Slope]\n---\nx")
			wantApproved(t, dir, "Slope")
		})
	}
}

func TestInvalidPlans(t *testing.T) {
	dir := t.TempDir()
	for name, in := range map[string]Input{
		"style guide":        {Name: "Style-Guide", Description: "d", Text: "t"},
		"repeated guide":     input("Limit", "limit"),
		"invalid guide name": input("a/b"),
		"empty guide name":   input(" "),
	} {
		if _, err := Save(dir, in); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	if entries, err := os.ReadDir(dir); err != nil || len(entries) != 0 {
		t.Errorf("an invalid plan was written: %v, %v", entries, err)
	}
}
