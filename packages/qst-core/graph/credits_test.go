package graph

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func readManifestFile(t *testing.T, dir string) string {
	t.Helper()
	content, err := os.ReadFile(filepath.Join(dir, "manifest.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	return string(content)
}

func TestValidateCredits(t *testing.T) {
	tests := []struct {
		name     string
		manifest string
		wantCode string
	}{
		{"neither", "", ""},
		{"empty fields at format 1", "authors: []\nlicense: \"\"\n", ""},
		{"both", "format: 2\nauthors: [Ada, Ben]\nlicense: CC-BY-4.0\n", ""},
		{"authors only", "format: 2\nauthors: [Ada]\n", ""},
		{"license only", "format: 2\nlicense: All rights reserved\n", ""},
		{"format 2 without either", "format: 2\n", ""},
		{"authors without a format", "authors: [Ada]\n", "manifest_credits_format"},
		{"license at format 1", "format: 1\nlicense: CC-BY-4.0\n", "manifest_credits_format"},
		{"blank author", "format: 2\nauthors: [Ada, \" \"]\n", "manifest_blank_author"},
		{"repeated author", "format: 2\nauthors: [Ada, \"Ada \"]\n", "manifest_duplicate_author"},
		{"blank license", "format: 2\nlicense: \"  \"\n", "manifest_blank_license"},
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

func TestUpdateManifestCredits(t *testing.T) {
	text := func(s string) *string { return &s }
	const saved = "format: 2\nauthors: [Ada, Ben]\nlicense: CC-BY-4.0\n"

	tests := []struct {
		name    string
		before  string
		authors []string
		license *string
		want    []string
		without []string
	}{
		{"left out keeps both", saved, nil, nil, []string{"format: 2\n", "authors: [Ada, Ben]\n", "license: CC-BY-4.0\n"}, nil},
		{"set raises a missing format", "", []string{" Ada "}, nil, []string{"format: 2\n", "authors: [Ada]\n"}, []string{"license"}},
		{"set raises format 1", "format: 1\n", nil, text(" CC0-1.0 "), []string{"format: 2\n", "license: CC0-1.0\n"}, []string{"authors"}},
		{"cleared stays at format 2", saved, []string{}, text(""), []string{"format: 2\n"}, []string{"authors", "license"}},
		{"unused leaves the format alone", "", nil, nil, nil, []string{"format", "authors", "license"}},
		{"saving repairs a missing format", "authors: [Ada]\n", nil, nil, []string{"format: 2\n", "authors: [Ada]\n"}, nil},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := writeFormatGraph(t, "manifest.yaml", tt.before)
			res, err := UpdateManifest(dir, ManifestInputDTO{
				Title: "Test", Scopes: []string{"definition"}, Authors: tt.authors, License: tt.license,
			})
			if err != nil || !res.Saved || !res.Validation.Valid {
				t.Fatalf("UpdateManifest failed: res=%+v err=%v", res, err)
			}
			got := readManifestFile(t, dir)
			for _, want := range tt.want {
				if !strings.Contains(got, want) {
					t.Errorf("expected %q in:\n%s", want, got)
				}
			}
			for _, unwanted := range tt.without {
				if strings.Contains(got, unwanted) {
					t.Errorf("unexpected %q in:\n%s", unwanted, got)
				}
			}
		})
	}
}

func TestUpdateManifestBlocksRepeatedAuthor(t *testing.T) {
	dir := writeFormatGraph(t, "manifest.yaml", "")
	before := readManifestFile(t, dir)
	res, err := UpdateManifest(dir, ManifestInputDTO{Title: "Test", Scopes: []string{"definition"}, Authors: []string{"Ada", "Ada"}})
	if err != nil || res.Saved {
		t.Fatalf("expected a blocked save: res=%+v err=%v", res, err)
	}
	if after := readManifestFile(t, dir); after != before {
		t.Errorf("a blocked save changed the manifest:\n%s", after)
	}
}

func TestCreateWorkspaceWithCredits(t *testing.T) {
	input := DefaultManifestInput("New", "")
	input.Authors = []string{"Ada"}
	res, err := CreateWorkspace(t.TempDir(), "credited", input)
	if err != nil || !res.Saved {
		t.Fatalf("CreateWorkspace failed: res=%+v err=%v", res, err)
	}
	if got := readManifestFile(t, res.DirPath); !strings.HasPrefix(got, "format: 2\n") || !strings.Contains(got, "authors: [Ada]\n") {
		t.Errorf("expected format 2 with the author, got:\n%s", got)
	}
}

func TestResolveLicense(t *testing.T) {
	tests := []struct{ license, wantName, wantURL string }{
		{"CC-BY-SA-4.0", "CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/"},
		{" cc-by-4.0 ", "CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"},
		{"CC0-1.0", "CC0 1.0", "https://creativecommons.org/publicdomain/zero/1.0/"},
		{"All rights reserved", "All rights reserved", ""},
		{"CC-BY-3.0", "CC-BY-3.0", ""},
		{"", "", ""},
	}
	for _, tt := range tests {
		if got := ResolveLicense(tt.license); got.Name != tt.wantName || got.URL != tt.wantURL {
			t.Errorf("ResolveLicense(%q) = %+v, want {%s %s}", tt.license, got, tt.wantName, tt.wantURL)
		}
	}
}
