package bundle

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestCompileMediaSymlinks(t *testing.T) {
	const secret = "SECRET-BYTES"
	outside := t.TempDir()
	writeFile(t, filepath.Join(outside, "secret.svg"), secret)

	tests := []struct {
		name    string
		target  string
		setup   func(t *testing.T, root string)
		bundled bool
	}{
		{
			name:   "file symlink escaping workspace",
			target: "link.svg",
			setup: func(t *testing.T, root string) {
				symlink(t, filepath.Join(outside, "secret.svg"), filepath.Join(root, "link.svg"))
			},
		},
		{
			name:   "directory symlink escaping workspace",
			target: "linked/secret.svg",
			setup: func(t *testing.T, root string) {
				symlink(t, outside, filepath.Join(root, "linked"))
			},
		},
		{
			name:   "relative symlink inside workspace",
			target: "link.svg",
			setup: func(t *testing.T, root string) {
				symlink(t, filepath.Join("images", "real.svg"), filepath.Join(root, "link.svg"))
			},
			bundled: true,
		},
		{
			name:   "absolute symlink inside workspace",
			target: "link.svg",
			setup: func(t *testing.T, root string) {
				symlink(t, filepath.Join(root, "images", "real.svg"), filepath.Join(root, "link.svg"))
			},
			bundled: true,
		},
		{
			name:   "directory symlink inside workspace",
			target: "linked/real.svg",
			setup: func(t *testing.T, root string) {
				symlink(t, "images", filepath.Join(root, "linked"))
			},
			bundled: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			parent := t.TempDir()
			root := filepath.Join(parent, "ws")
			writeFile(t, filepath.Join(root, "qst.yaml"), "title: Links\nscopes: [definition]\n")
			writeFile(t, filepath.Join(root, "images", "real.svg"), "REAL-BYTES")
			writeFile(t, filepath.Join(root, "intro.md"), "---\nscope: definition\n---\n# Intro\n\n![x]("+tt.target+")\n")
			tt.setup(t, root)

			// A workspace below a symlinked directory must behave the same.
			alias := filepath.Join(t.TempDir(), "alias")
			symlink(t, parent, alias)

			for _, dir := range []string{root, filepath.Join(alias, "ws")} {
				compiled, err := Compile(dir, CompileOptions{})
				if err != nil {
					t.Fatalf("Compile(%s): %v", dir, err)
				}
				for path, f := range compiled.Files {
					if strings.Contains(string(f.Data), secret) {
						t.Fatalf("outside file leaked into %s", path)
					}
				}

				file, ok := compiled.Files["media/"+tt.target]
				if ok != tt.bundled {
					t.Fatalf("bundled = %v, want %v", ok, tt.bundled)
				}
				warnings := strings.Join(compiled.Warnings, "\n")
				if tt.bundled {
					if string(file.Data) != "REAL-BYTES" {
						t.Fatalf("unexpected media bytes %q", file.Data)
					}
					if warnings != "" {
						t.Fatalf("unexpected warnings: %s", warnings)
					}
				} else if !strings.Contains(warnings, "skipped media path escaping workspace: \""+tt.target+"\"") {
					t.Fatalf("missing escape warning, got: %q", warnings)
				}
			}
		})
	}
}
