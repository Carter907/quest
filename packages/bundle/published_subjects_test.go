package bundle

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestCompilePublishesSubjects(t *testing.T) {
	tests := []struct {
		name     string
		subjects string
		want     string // empty means the field is left out
	}{
		{"none", "", ""},
		{"empty list", "subjects: []\n", ""},
		{"manifest order", "subjects: [Science, Data and AI, Law]\n", `"subjects":["Science","Data and AI","Law"]`},
		{"extra spaces", "subjects: [\" Law \"]\n", `"subjects":["Law"]`},
		{"blank", "subjects: [\" \"]\n", ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			writeFile(t, filepath.Join(dir, "manifest.yaml"), "format: 4\ntitle: Test\n"+tt.subjects+"scopes: [definition]\n")
			writeFile(t, filepath.Join(dir, "Guide.md"), "---\nscope: definition\n---\n# Guide\n")

			b, err := Compile(dir, CompileOptions{})
			if err != nil {
				t.Fatal(err)
			}
			published, err := json.Marshal(b.Manifest.Graph)
			if err != nil {
				t.Fatal(err)
			}
			got := string(published)
			if tt.want == "" && strings.Contains(got, `"subjects"`) {
				t.Errorf("unexpected subjects in %s", got)
			}
			if !strings.Contains(got, tt.want) {
				t.Errorf("expected %s in %s", tt.want, got)
			}
		})
	}
}
