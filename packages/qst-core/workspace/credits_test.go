package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/graph"
)

func TestGuideEditsKeepOptionalFields(t *testing.T) {
	const fields = "subjects: [Mathematics, Education]\nauthors: [Ada, Ben]\nlicense: CC-BY-4.0\nsources:\n  - title: Book\n    by: Cy\n"
	dir := t.TempDir()
	for name, content := range map[string]string{
		"manifest.yaml": "format: 4\ntitle: Test\n" + fields + "scopes: [definition]\ntours:\n  - name: Tour\n    guides: [Guide, Other]\n",
		"Guide.md":      "---\nscope: definition\n---\n# Guide\n",
		"Other.md":      "---\nscope: definition\n---\n# Other\n",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	check := func(step string, res *graph.GraphMutationResultDTO, err error, tour string) {
		t.Helper()
		if err != nil || !res.Saved {
			t.Fatalf("%s failed: res=%+v err=%v", step, res, err)
		}
		content, err := os.ReadFile(filepath.Join(dir, "manifest.yaml"))
		if err != nil {
			t.Fatal(err)
		}
		got := string(content)
		if !strings.Contains(got, tour) {
			t.Fatalf("%s: expected %q in the tour, got:\n%s", step, tour, got)
		}
		if !strings.HasPrefix(got, "format: 4\n") || !strings.Contains(got, fields) {
			t.Errorf("%s: expected the format and optional fields to be kept, got:\n%s", step, got)
		}
	}

	res, err := RenameGuide(dir, "Guide", "Renamed")
	check("RenameGuide", res, err, "Renamed")
	res, err = DeleteGuide(dir, "Renamed", DeleteGuideOptions{UnlinkReferences: true, ItemAction: "delete"})
	check("DeleteGuide", res, err, "Other")
}
