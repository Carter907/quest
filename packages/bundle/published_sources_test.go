package bundle

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestCompilePublishesSources(t *testing.T) {
	tests := []struct {
		name    string
		sources string
		want    string // empty means the field is left out
	}{
		{"none", "", ""},
		{"every field", "sources: [{title: Book, by: Ada, url: \"https://example.com\", note: Sets the order.}]\n",
			`"sources":[{"title":"Book","by":"Ada","url":"https://example.com","note":"Sets the order."}]`},
		{"manifest order", "sources: [{title: Zebra}, {title: Apple}]\n", `"sources":[{"title":"Zebra"},{"title":"Apple"}]`},
		{"unsafe link", "sources: [{title: Book, url: \"javascript:alert(1)\"}]\n", `"sources":[{"title":"Book"}]`},
		{"local file", "sources: [{title: Book, url: .materials/book.pdf}]\n", `"sources":[{"title":"Book"}]`},
		{"unknown field", "sources: [{title: Book, path: .materials/book.pdf}]\n", `"sources":[{"title":"Book"}]`},
		{"no title", "sources: [{by: Ada}]\n", ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			writeFile(t, filepath.Join(dir, "manifest.yaml"), "format: 3\ntitle: Test\n"+tt.sources+"scopes: [definition]\n")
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
			if tt.want == "" && strings.Contains(got, `"sources"`) {
				t.Errorf("unexpected sources in %s", got)
			}
			if !strings.Contains(got, tt.want) {
				t.Errorf("expected %s in %s", tt.want, got)
			}
		})
	}
}
