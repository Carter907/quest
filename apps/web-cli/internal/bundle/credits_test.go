package bundle

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestCompilePublishesCredits(t *testing.T) {
	const byLicense = `"license":{"name":"CC BY 4.0","url":"https://creativecommons.org/licenses/by/4.0/"}`

	tests := []struct {
		name    string
		credits string
		want    []string
	}{
		{"both", "authors: [Ada, Ben]\nlicense: cc-by-4.0\n", []string{`"authors":["Ada","Ben"]`, byLicense}},
		{"authors only", "authors: [Ada]\n", []string{`"authors":["Ada"]`}},
		{"other license", "license: All rights reserved\n", []string{`"license":{"name":"All rights reserved"}`}},
		{"neither", "", nil},
		{"blank", "authors: [\" \"]\nlicense: \" \"\n", nil},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			writeFile(t, filepath.Join(dir, "manifest.yaml"), "format: 2\ntitle: Test\n"+tt.credits+"scopes: [definition]\n")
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
			for _, want := range tt.want {
				if !strings.Contains(got, want) {
					t.Errorf("expected %s in %s", want, got)
				}
			}
			for _, field := range []string{`"authors"`, `"license"`} {
				if !strings.Contains(strings.Join(tt.want, ""), field) && strings.Contains(got, field) {
					t.Errorf("unexpected %s in %s", field, got)
				}
			}
		})
	}
}
