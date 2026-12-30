package graph

import (
	"reflect"
	"strings"
	"testing"
)

func TestValidateSubjects(t *testing.T) {
	const (
		needsFormat = "manifest_subjects_format"
		blank       = "manifest_blank_subject"
		duplicate   = "manifest_duplicate_subject"
	)
	tests := []struct {
		name     string
		manifest string
		wantCode string
	}{
		{"none", "", ""},
		{"empty list at format 1", "subjects: []\n", ""},
		{"format 4 without subjects", "format: 4\n", ""},
		{"one", "format: 4\nsubjects: [Mathematics]\n", ""},
		{"three", "format: 4\nsubjects: [Science, Data and AI, Law]\n", ""},
		{"any name", "format: 4\nsubjects: [Chess]\n", ""},
		{"without a format", "subjects: [Law]\n", needsFormat},
		{"at format 3", "format: 3\nsubjects: [Law]\n", needsFormat},
		{"empty name", "format: 4\nsubjects: [Law, \"\"]\n", blank},
		{"blank name", "format: 4\nsubjects: [\" \"]\n", blank},
		{"repeated name", "format: 4\nsubjects: [Law, \"Law \"]\n", duplicate},
		{"repeated in another case", "format: 4\nsubjects: [Law, law]\n", duplicate},
		{"four", "format: 4\nsubjects: [Arts, Health, History, Law]\n", "manifest_too_many_subjects"},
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

func TestUpdateManifestSubjects(t *testing.T) {
	const saved = "format: 4\nsubjects: [Mathematics, Education]\n"
	both := []string{"Mathematics", "Education"}

	tests := []struct {
		name       string
		before     string
		subjects   []string
		want       []string
		wantFormat int
	}{
		{"left out keeps them", saved, nil, both, 4},
		{"set raises a missing format", "", both, both, 4},
		{"set raises format 3", "format: 3\nsources: [{title: Book}]\n", both, both, 4},
		{"set trims names", "", []string{" Mathematics ", "Education "}, both, 4},
		{"set replaces them", saved, []string{"Law"}, []string{"Law"}, 4},
		{"cleared stays at format 4", saved, []string{}, []string{}, 4},
		{"unused leaves the format alone", "format: 1\n", nil, []string{}, 1},
		{"saving repairs the format", "format: 3\nsubjects: [Law]\n", nil, []string{"Law"}, 4},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := writeFormatGraph(t, "manifest.yaml", tt.before)
			res, err := UpdateManifest(dir, ManifestInputDTO{Title: "Test", Scopes: []string{"definition"}, Subjects: tt.subjects})
			if err != nil || !res.Saved || !res.Validation.Valid {
				t.Fatalf("UpdateManifest failed: res=%+v err=%v", res, err)
			}
			g, err := Load(dir)
			if err != nil {
				t.Fatal(err)
			}
			if g.Format != tt.wantFormat || !reflect.DeepEqual(g.Subjects, tt.want) {
				t.Errorf("saved format %d and %q, want format %d and %q", g.Format, g.Subjects, tt.wantFormat, tt.want)
			}
			if got := readManifestFile(t, dir); len(tt.want) == 0 && strings.Contains(got, "subjects") {
				t.Errorf("unexpected subjects in:\n%s", got)
			}
		})
	}
}

func TestUpdateManifestBlocksTooManySubjects(t *testing.T) {
	dir := writeFormatGraph(t, "manifest.yaml", "")
	before := readManifestFile(t, dir)
	res, err := UpdateManifest(dir, ManifestInputDTO{
		Title: "Test", Scopes: []string{"definition"}, Subjects: []string{"Arts", "Health", "History", "Law"},
	})
	if err != nil || res.Saved {
		t.Fatalf("expected a blocked save: res=%+v err=%v", res, err)
	}
	if after := readManifestFile(t, dir); after != before {
		t.Errorf("a blocked save changed the manifest:\n%s", after)
	}
}

func TestCreateWorkspaceWithSubjects(t *testing.T) {
	input := DefaultManifestInput("New", "")
	input.Subjects = []string{"Data and AI"}
	res, err := CreateWorkspace(t.TempDir(), "with-subjects", input)
	if err != nil || !res.Saved {
		t.Fatalf("CreateWorkspace failed: res=%+v err=%v", res, err)
	}
	if got := readManifestFile(t, res.DirPath); !strings.HasPrefix(got, "format: 4\n") || !strings.Contains(got, "subjects: [Data and AI]\n") {
		t.Errorf("expected format 4 with the subject, got:\n%s", got)
	}
}
