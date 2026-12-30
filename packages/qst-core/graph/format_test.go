package graph

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeFormatGraph(t *testing.T, filename, format string) string {
	t.Helper()
	dir := t.TempDir()
	files := map[string]string{
		filename:   format + "title: Test\nscopes: [definition]\ntours: []\n",
		"Guide.md": "---\nscope: definition\n---\n# Guide\n",
	}
	for name, content := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func TestManifestFormat(t *testing.T) {
	tooNew := fmt.Sprintf("format: %d\n", SupportedFormat+1)
	newer := fmt.Sprintf("uses format %d, but this version of Quest supports up to format %d", SupportedFormat+1, SupportedFormat)
	const invalid = "invalid format in manifest"

	tests := []struct {
		name    string
		format  string
		wantErr string
	}{
		{"missing", "", ""},
		{"current", "format: 1\n", ""},
		{"credits", "format: 2\n", ""},
		{"sources", "format: 3\n", ""},
		{"subjects", "format: 4\n", ""},
		{"newer", tooNew, newer},
		{"newer with a field that changed type", tooNew + "strict_coverage: {level: high}\n", newer},
		{"zero", "format: 0\n", invalid},
		{"negative", "format: -1\n", invalid},
		{"text", "format: latest\n", invalid},
		{"quoted number", "format: \"1\"\n", invalid},
		{"decimal", "format: 1.5\n", invalid},
		{"empty", "format:\n", invalid},
		{"list", "format: [1]\n", invalid},
	}

	for _, tt := range tests {
		for _, filename := range manifestCandidates {
			t.Run(tt.name+" in "+filename, func(t *testing.T) {
				dir := writeFormatGraph(t, filename, tt.format)
				_, loadErr := LoadFull(dir)
				_, strictErr := LoadFullStrict(dir)
				_, validateErr := Validate(dir)
				for source, err := range map[string]error{"LoadFull": loadErr, "LoadFullStrict": strictErr, "Validate": validateErr} {
					if tt.wantErr == "" && err != nil {
						t.Errorf("%s: unexpected error: %v", source, err)
					}
					if tt.wantErr != "" && (err == nil || !strings.Contains(err.Error(), tt.wantErr)) {
						t.Errorf("%s: expected error containing %q, got %v", source, tt.wantErr, err)
					}
				}
			})
		}
	}
}

func TestEditsRefuseNewerFormat(t *testing.T) {
	newer := fmt.Sprintf("format: %d\n", SupportedFormat+1)
	edits := map[string]func(dir string) error{
		"CreateGuide": func(dir string) error {
			_, err := CreateGuide(dir, CreateGuideRequest{ID: "New", Scope: "definition"})
			return err
		},
		"SaveGuide": func(dir string) error {
			_, err := SaveGuide(dir, SaveGuideRequest{ID: "Guide", Scope: "definition", Body: "changed"})
			return err
		},
		"MoveGuide": func(dir string) error {
			_, err := MoveGuide(dir, "Guide", "folder")
			return err
		},
		"UpdateManifest": func(dir string) error {
			_, err := UpdateManifest(dir, ManifestInputDTO{Title: "Changed", Scopes: []string{"definition"}})
			return err
		},
		// Renaming and deleting a guide both start from a snapshot.
		"LoadSnapshot": func(dir string) error {
			_, err := LoadSnapshot(dir)
			return err
		},
	}

	for name, edit := range edits {
		t.Run(name, func(t *testing.T) {
			dir := writeFormatGraph(t, "manifest.yaml", newer)
			original := writeFormatGraph(t, "manifest.yaml", newer)

			if err := edit(dir); err == nil || !strings.Contains(err.Error(), "but this version of Quest supports up to") {
				t.Errorf("expected a format error, got %v", err)
			}

			entries, err := os.ReadDir(dir)
			if err != nil {
				t.Fatal(err)
			}
			if len(entries) != 2 {
				t.Errorf("expected no new files, got %v", entries)
			}
			for _, file := range []string{"manifest.yaml", "Guide.md"} {
				got, err := os.ReadFile(filepath.Join(dir, file))
				if err != nil {
					t.Fatal(err)
				}
				want, err := os.ReadFile(filepath.Join(original, file))
				if err != nil {
					t.Fatal(err)
				}
				if string(got) != string(want) {
					t.Errorf("%s changed:\n%s", file, got)
				}
			}
		})
	}
}

func TestSavingManifestKeepsFormat(t *testing.T) {
	for name, format := range map[string]string{"present": "format: 1\n", "missing": ""} {
		t.Run(name, func(t *testing.T) {
			dir := writeFormatGraph(t, "manifest.yaml", format)
			res, err := UpdateManifest(dir, ManifestInputDTO{Title: "Changed", Scopes: []string{"definition"}})
			if err != nil || !res.Saved {
				t.Fatalf("UpdateManifest failed: res=%+v err=%v", res, err)
			}
			saved, err := os.ReadFile(filepath.Join(dir, "manifest.yaml"))
			if err != nil {
				t.Fatal(err)
			}
			if !strings.HasPrefix(string(saved), format+"title: Changed\n") {
				t.Errorf("expected the manifest to start with %q, got:\n%s", format+"title: Changed", saved)
			}
		})
	}
}

func TestCreateWorkspaceWritesFormat(t *testing.T) {
	res, err := CreateWorkspace(t.TempDir(), "new-graph", DefaultManifestInput("New", ""))
	if err != nil || !res.Saved {
		t.Fatalf("CreateWorkspace failed: res=%+v err=%v", res, err)
	}
	saved, err := os.ReadFile(filepath.Join(res.DirPath, "manifest.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(string(saved), "format: 1\n") {
		t.Errorf("expected a new manifest to start with its format, got:\n%s", saved)
	}
}
