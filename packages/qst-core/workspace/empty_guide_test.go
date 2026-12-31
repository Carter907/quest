package workspace

import (
	"testing"

	"github.com/Carter907/quest/packages/qst-core/graph"
)

// An empty guide is an error, but writing a graph starts with empty guides, so it must not block any edit.
func TestEmptyGuide(t *testing.T) {
	const message = `Guide "Draft" has an empty body`
	res := checkGraph(t, map[string]string{
		"Draft.md": "---\nscope: concept\nprerequisites: [Loops]\n---\n \n\t\n",
	})
	wantIssue(t, res, "error", message)

	dir := t.TempDir()
	writeFile(t, dir, "manifest.yaml", "title: Test\nscopes: [concept]\n")
	saved := func(step string, res *graph.GraphMutationResultDTO, err error) {
		t.Helper()
		if err != nil {
			t.Fatalf("%s: %v", step, err)
		}
		if !res.Saved {
			t.Fatalf("%s wasn't saved: %+v", step, res.Validation.Issues)
		}
	}

	created, err := graph.CreateGuide(dir, graph.CreateGuideRequest{ID: "Draft", Scope: "concept"})
	saved("create", created, err)
	if created.Validation.Valid {
		t.Error("a new empty guide was reported as valid")
	}
	other, err := graph.CreateGuide(dir, graph.CreateGuideRequest{ID: "Other", Scope: "concept", Body: "Text."})
	saved("create another", other, err)
	edited, err := graph.SaveGuide(dir, graph.SaveGuideRequest{ID: "Draft", Scope: "concept", Prerequisites: []string{"Other"}})
	saved("save", edited, err)
	settings, err := graph.UpdateManifest(dir, graph.ManifestInputDTO{Title: "New", Scopes: []string{"concept"}})
	saved("change settings", settings, err)
	renamed, err := RenameGuide(dir, "Draft", "Later")
	saved("rename the empty guide", renamed, err)

	change := Change{Kind: "guide", Action: "rename", Names: []string{"Later"}, NewName: "Draft"}
	preview, err := PreviewChange(dir, change)
	if err != nil {
		t.Fatal(err)
	}
	if len(preview.NewProblems) != 0 {
		t.Errorf("renaming the empty guide reports new problems: %q", preview.NewProblems)
	}
	if _, err := ApplyChange(dir, change, preview.Token); err != nil {
		t.Fatal(err)
	}

	deleted, err := DeleteGuide(dir, "Other", DeleteGuideOptions{UnlinkReferences: true})
	saved("delete a guide beside it", deleted, err)
	deleted, err = DeleteGuide(dir, "Draft", DeleteGuideOptions{UnlinkReferences: true})
	saved("delete the empty guide", deleted, err)
}
