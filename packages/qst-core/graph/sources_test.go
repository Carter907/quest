package graph

import (
	"reflect"
	"strings"
	"testing"
)

func TestValidateSources(t *testing.T) {
	const (
		needsFormat = "manifest_sources_format"
		untitled    = "manifest_untitled_source"
		invalidURL  = "manifest_invalid_source_url"
	)
	withURL := func(url string) string { return "format: 3\nsources: [{title: Book, url: \"" + url + "\"}]\n" }

	tests := []struct {
		name     string
		manifest string
		wantCode string
	}{
		{"none", "", ""},
		{"empty list at format 1", "sources: []\n", ""},
		{"format 3 without sources", "format: 3\n", ""},
		{"every field", "format: 3\nsources: [{title: Book, by: Ada and Ben, url: \"https://example.com/book\", note: Sets the order.}]\n", ""},
		{"title only", "format: 3\nsources: [{title: Book}]\n", ""},
		{"with credits", "format: 3\nauthors: [Ada]\nlicense: CC-BY-4.0\nsources: [{title: Book}]\n", ""},
		{"without a format", "sources: [{title: Book}]\n", needsFormat},
		{"at format 2", "format: 2\nsources: [{title: Book}]\n", needsFormat},
		{"no title", "format: 3\nsources: [{title: Book}, {by: Ada}]\n", untitled},
		{"blank title", "format: 3\nsources: [{title: \" \"}]\n", untitled},
		{"repeated title", "format: 3\nsources: [{title: Book}, {title: \"Book \"}]\n", "manifest_duplicate_source"},
		{"http", withURL("http://example.com"), ""},
		{"uppercase scheme", withURL("HTTPS://example.com"), ""},
		{"script", withURL("javascript:alert(1)"), invalidURL},
		{"local file", withURL("file:///home/ada/book.pdf"), invalidURL},
		{"path", withURL(".materials/book.pdf"), invalidURL},
		{"no scheme", withURL("example.com/book"), invalidURL},
		{"no host", withURL("https://"), invalidURL},
		{"blank url", withURL(" "), invalidURL},
		{"space before url", withURL(" https://example.com"), invalidURL},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			res, err := Validate(writeFormatGraph(t, "manifest.yaml", tt.manifest))
			if err != nil {
				t.Fatal(err)
			}
			var codes []string
			for _, issue := range res.Issues {
				if issue.Severity == "error" {
					codes = append(codes, issue.Code)
				}
			}
			if got := strings.Join(codes, ","); got != tt.wantCode {
				t.Errorf("errors = %q, want %q", got, tt.wantCode)
			}
		})
	}
}

func TestUpdateManifestSources(t *testing.T) {
	const saved = "format: 3\nsources: [{title: Book, by: Ada and Ben, url: \"https://example.com/book\", note: Sets the order.}]\n"
	book := []SourceDTO{{Title: "Book", By: "Ada and Ben", URL: "https://example.com/book", Note: "Sets the order."}}

	tests := []struct {
		name       string
		before     string
		sources    []SourceDTO
		want       []SourceDTO
		wantFormat int
	}{
		{"left out keeps them", saved, nil, book, 3},
		{"set raises a missing format", "", book, book, 3},
		{"set raises format 2", "format: 2\nauthors: [Ada]\n", book, book, 3},
		{"set trims every field", "", []SourceDTO{{" Book ", " Ada and Ben ", " https://example.com/book ", " Sets the order. "}}, book, 3},
		{"cleared stays at format 3", saved, []SourceDTO{}, []SourceDTO{}, 3},
		{"unused leaves the format alone", "format: 1\n", nil, []SourceDTO{}, 1},
		{"saving repairs the format", "format: 2\nsources: [{title: Book}]\n", nil, []SourceDTO{{Title: "Book"}}, 3},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := writeFormatGraph(t, "manifest.yaml", tt.before)
			res, err := UpdateManifest(dir, ManifestInputDTO{Title: "Test", Scopes: []string{"definition"}, Sources: tt.sources})
			if err != nil || !res.Saved || !res.Validation.Valid {
				t.Fatalf("UpdateManifest failed: res=%+v err=%v", res, err)
			}
			g, err := Load(dir)
			if err != nil {
				t.Fatal(err)
			}
			if g.Format != tt.wantFormat || !reflect.DeepEqual(g.Sources, tt.want) {
				t.Errorf("saved format %d and %+v, want format %d and %+v", g.Format, g.Sources, tt.wantFormat, tt.want)
			}
			if got := readManifestFile(t, dir); len(tt.want) == 0 && strings.Contains(got, "sources") {
				t.Errorf("unexpected sources in:\n%s", got)
			}
		})
	}
}

func TestUpdateManifestBlocksUnsafeSource(t *testing.T) {
	dir := writeFormatGraph(t, "manifest.yaml", "")
	before := readManifestFile(t, dir)
	res, err := UpdateManifest(dir, ManifestInputDTO{
		Title: "Test", Scopes: []string{"definition"}, Sources: []SourceDTO{{Title: "Book", URL: "javascript:alert(1)"}},
	})
	if err != nil || res.Saved {
		t.Fatalf("expected a blocked save: res=%+v err=%v", res, err)
	}
	if after := readManifestFile(t, dir); after != before {
		t.Errorf("a blocked save changed the manifest:\n%s", after)
	}
}

func TestCreateWorkspaceWithSources(t *testing.T) {
	input := DefaultManifestInput("New", "")
	input.Sources = []SourceDTO{{Title: "Book"}}
	res, err := CreateWorkspace(t.TempDir(), "sourced", input)
	if err != nil || !res.Saved {
		t.Fatalf("CreateWorkspace failed: res=%+v err=%v", res, err)
	}
	if got := readManifestFile(t, res.DirPath); !strings.HasPrefix(got, "format: 3\n") || !strings.Contains(got, "sources:\n  - title: Book\n") {
		t.Errorf("expected format 3 with the source, got:\n%s", got)
	}
}

func TestShownSources(t *testing.T) {
	got := ShownSources([]SourceDTO{
		{Title: " Book ", URL: " https://example.com ", Note: "Sets the order."},
		{Title: " ", By: "Ada"},
		{Title: "Script", URL: "javascript:alert(1)"},
		{Title: "File", URL: ".materials/book.pdf"},
	})
	want := []SourceDTO{{Title: "Book", URL: "https://example.com", Note: "Sets the order."}, {Title: "Script"}, {Title: "File"}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("ShownSources = %+v, want %+v", got, want)
	}
}
