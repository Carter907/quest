package graph

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Graphs written before adherence was removed still carry it. The field must neither
// block validation nor survive the next save.
func TestRemovedAdherenceFieldsAreIgnored(t *testing.T) {
	tests := []struct {
		name       string
		adherences string
		adherence  string
	}{
		{"listed value", "adherences: [strict, detailed]\n", "    adherence: strict\n"},
		{"unlisted value", "adherences: [strict]\n", "    adherence: made_up\n"},
		{"value without a manifest list", "", "    adherence: strict\n"},
		{"manifest list without a value", "adherences: [strict]\n", ""},
		{"neither", "", ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			body := "## Child\n\nText.\n"
			files := map[string]string{
				"manifest.yaml": "title: Old Graph\nscopes: [definition, description]\n" + tt.adherences + "require_subguides: true\ntours: []\n",
				"Child.md":      "---\nscope: definition\n---\n# Child\n",
				"Parent.md":     "---\nscope: description\nsub_guides:\n  - guide: Child\n" + tt.adherence + "    segment: \"## Child\"\n---\n" + body,
			}
			for name, content := range files {
				if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
					t.Fatal(err)
				}
			}

			res, err := Validate(dir)
			if err != nil || !res.Valid || res.ErrorCount != 0 {
				t.Fatalf("expected a valid graph: res=%+v err=%v", res, err)
			}

			saved, err := SaveGuide(dir, SaveGuideRequest{
				ID:        "Parent",
				Scope:     "description",
				SubGuides: []SubGuideDTO{{Guide: "Child", Segment: "## Child"}},
				Body:      body,
			})
			if err != nil || !saved.Saved {
				t.Fatalf("SaveGuide failed: res=%+v err=%v", saved, err)
			}
			updated, err := UpdateManifest(dir, ManifestInputDTO{
				Title:            "Old Graph",
				Scopes:           []string{"definition", "description"},
				RequireSubguides: true,
			})
			if err != nil || !updated.Saved {
				t.Fatalf("UpdateManifest failed: res=%+v err=%v", updated, err)
			}
			for _, name := range []string{"Parent.md", "manifest.yaml"} {
				content, err := os.ReadFile(filepath.Join(dir, name))
				if err != nil {
					t.Fatal(err)
				}
				if strings.Contains(string(content), "adherence") {
					t.Errorf("expected saving to drop adherence from %s, got:\n%s", name, content)
				}
			}
		})
	}
}
