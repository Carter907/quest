package bundle

import (
	"maps"
	"path/filepath"
	"slices"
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
			writeFile(t, filepath.Join(root, "manifest.yaml"), "title: Links\nscopes: [definition]\n")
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
				} else if !strings.Contains(warnings, "image \""+tt.target+"\" is outside the graph") {
					t.Fatalf("missing escape warning, got: %q", warnings)
				}
			}
		})
	}
}

func TestRewriteMarkdownMedia(t *testing.T) {
	root := t.TempDir()
	for _, name := range []string{"a.png", "my map.png", "plan (1).png", ".materials/a.png", "_.materials/a.png", "folder/b.png"} {
		writeFile(t, filepath.Join(root, "images", filepath.FromSlash(name)), name)
	}
	for name, tt := range map[string]struct {
		text, want string
		warning    string
	}{
		"plain":            {text: `![A](a.png)`, want: `![A](/data/media/images/a.png)`},
		"double quotes":    {text: `![A](a.png "Title")`, want: `![A](/data/media/images/a.png "Title")`},
		"single quotes":    {text: `![A](a.png 'Title')`, want: `![A](/data/media/images/a.png 'Title')`},
		"encoded space":    {text: `![A](my%20map.png)`, want: `![A](/data/media/images/my%20map.png)`},
		"angle brackets":   {text: `![A](<my map.png> "Title")`, want: `![A](/data/media/images/my%20map.png "Title")`},
		"brackets in name": {text: `![A](<plan (1).png>) ![B](plan%20(1).png)`, want: `![A](/data/media/images/plan%20%281%29.png) ![B](/data/media/images/plan%20%281%29.png)`},
		"brackets in alt":  {text: `![A [b] \]](a.png)`, want: `![A [b] \]](/data/media/images/a.png)`},
		"dot folder":       {text: `![A](.materials/a.png) ![B](_.materials/a.png)`, want: `![A](/data/media/images/_.materials/a.png) ![B](/data/media/images/__.materials/a.png)`},
		"HTML":             {text: `<img alt="a > b" src='my map.png' width=9>`, want: `<img alt="a > b" src="/data/media/images/my%20map.png" width=9>`},
		"HTML data-src":    {text: `<img data-src="a.png">`, want: `<img data-src="a.png">`},
		"other sites":      {text: `![A](https://example.com/a.png)`, want: `![A](https://example.com/a.png)`},
		"not an image":     {text: `[A](gone.png)`, want: `[A](gone.png)`},
		"missing":          {text: "![A](gone.png)\n![A](gone.png)", want: "![A](gone.png)\n![A](gone.png)", warning: `here: image "gone.png" doesn't exist`},
		"missing HTML":     {text: `<img src="gone.png">`, want: `<img src="gone.png">`, warning: `here: image "gone.png" doesn't exist`},
		"a folder":         {text: `![A](folder)`, want: `![A](folder)`, warning: `here: image "folder" isn't a file`},
		"code span":        {text: "`![A](gone.png)` ``a ` ![B](a.png)`` ![C](a.png)", want: "`![A](gone.png)` ``a ` ![B](a.png)`` ![C](/data/media/images/a.png)"},
		"code block":       {text: "```md\n![A](gone.png)\n``\n<img src=\"a.png\">\n```\n![B](a.png)\n", want: "```md\n![A](gone.png)\n``\n<img src=\"a.png\">\n```\n![B](/data/media/images/a.png)\n"},
		"code in a list":   {text: "- ~~~\n  ![A](gone.png)\n  ~~~\n- ![B](a.png)", want: "- ~~~\n  ![A](gone.png)\n  ~~~\n- ![B](/data/media/images/a.png)"},
		"open code block":  {text: "```\n![A](gone.png)", want: "```\n![A](gone.png)"},
		"stray backticks":  {text: "A ` here.\n\n![A](a.png)\n\nAnother ` here, and \\`![B](a.png)\\`.", want: "A ` here.\n\n![A](/data/media/images/a.png)\n\nAnother ` here, and \\`![B](/data/media/images/a.png)\\`."},
	} {
		t.Run(name, func(t *testing.T) {
			media := newMediaCollector(root)
			if got := media.rewriteMarkdownMedia(tt.text, filepath.Join(root, "images"), "here"); got != tt.want {
				t.Errorf("got  %s\nwant %s", got, tt.want)
			}
			if got := strings.Join(media.warnings, "\n"); got != tt.warning {
				t.Errorf("warnings: %q, want %q", got, tt.warning)
			}
		})
	}

	media := newMediaCollector(root)
	media.rewriteMarkdownMedia("![A](.materials/a.png) ![B](_.materials/a.png)", filepath.Join(root, "images"), "here")
	if string(media.files["media/images/_.materials/a.png"]) != ".materials/a.png" || string(media.files["media/images/__.materials/a.png"]) != "_.materials/a.png" {
		t.Errorf("images were mixed up: %v", media.files)
	}
}

// An image link must not publish a reader's notes, or any other file that isn't a picture.
func TestCompileListsImages(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "manifest.yaml"), "title: Images\nscopes: [definition]\n")
	writeFile(t, filepath.Join(root, ".art", "a b.png"), "A")
	writeFile(t, filepath.Join(root, "notes.txt"), "B")
	writeFile(t, filepath.Join(root, "unused.png"), "C")
	writeFile(t, filepath.Join(root, "guides", "intro.md"), "---\nscope: definition\n---\n# Intro\n\n"+
		"![x](../.art/a%20b.png) ![x](../notes.txt) ![x](gone.png) ![x](../../out.png) ![x](https://example.com/x.png)\n")

	compiled, err := Compile(root, CompileOptions{})
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{".art/a b.png": "media/_.art/a b.png", "notes.txt": "", "guides/gone.png": ""}
	if !maps.Equal(compiled.Images, want) {
		t.Errorf("got %q, want %q", compiled.Images, want)
	}
	if file := compiled.Files[compiled.Images[".art/a b.png"]]; string(file.Data) != "A" {
		t.Errorf("the image's file has %q", file.Data)
	}
}

func TestCompileLeavesOutFilesThatAreNotImages(t *testing.T) {
	const secret = "SECRET-NOTES"
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "manifest.yaml"), "title: Links\nscopes: [definition]\n")
	writeFile(t, filepath.Join(root, ".notes.json"), secret)
	writeFile(t, filepath.Join(root, "PHOTO.PNG"), "REAL-BYTES")
	writeFile(t, filepath.Join(root, "intro.md"),
		"---\nscope: definition\n---\n# Intro\n\n![a](.notes.json) <img src=\"link.png\"> ![b](PHOTO.PNG)\n")
	symlink(t, ".notes.json", filepath.Join(root, "link.png"))

	compiled, err := Compile(root, CompileOptions{})
	if err != nil {
		t.Fatal(err)
	}
	for path, f := range compiled.Files {
		if strings.Contains(string(f.Data), secret) {
			t.Errorf("notes leaked into %s", path)
		}
	}
	if _, ok := compiled.Files["media/PHOTO.PNG"]; !ok {
		t.Error("the picture was left out")
	}
	want := []string{
		`guide "intro": image ".notes.json" isn't a kind of picture that can be published, so it was left out`,
		`guide "intro": image "link.png" isn't a kind of picture that can be published, so it was left out`,
	}
	if !slices.Equal(compiled.Warnings, want) {
		t.Errorf("warnings: %q, want %q", compiled.Warnings, want)
	}
}
