package graph

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/revision"
)

// writeCommentGraph writes a graph with this manifest and the guides "Guide" and "Other".
func writeCommentGraph(t *testing.T, manifest string) string {
	t.Helper()
	dir := t.TempDir()
	files := map[string]string{
		"manifest.yaml": manifest,
		"Guide.md":      "---\nscope: definition\n---\n# Guide\n",
		"Other.md":      "---\nscope: definition\n---\n# Other\n",
	}
	for name, content := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

// settingsOf returns the input that saves a graph's settings as they are.
func settingsOf(g *GraphDTO) ManifestInputDTO {
	return ManifestInputDTO{
		Title: g.Title, Description: g.Description, Scopes: g.Scopes, Tours: g.Tours,
		RelaxedSubguides: g.RelaxedSubguides, StrictCoverage: g.StrictCoverage, RequireSubguides: g.RequireSubguides,
		BaseRevision: g.ManifestRevision,
	}
}

func TestSavingSettingsKeepsTheRestOfTheManifest(t *testing.T) {
	addTour := func(in *ManifestInputDTO) { in.Tours = append(in.Tours, TourDTO{Name: "New"}) }
	setTitle := func(in *ManifestInputDTO) { in.Title = "Changed" }

	tests := []struct {
		name, manifest string
		edit           func(in *ManifestInputDTO)
		want           string
	}{
		// The first five are the cases of tour_save_test.go in the qst repository.
		{
			"comments and style",
			"# Agreed with Sam\ntitle: \"A: demo\" # shown on the site\nscopes: [definition, description]\n# Reading orders\ntours:\n    # for newcomers\n    - name: Old\n      guides: [Guide]\n# The end\n",
			addTour,
			"# Agreed with Sam\ntitle: \"A: demo\" # shown on the site\nscopes: [definition, description]\n# Reading orders\ntours:\n    # for newcomers\n    - name: Old\n      guides: [Guide]\n    - name: New\n      guides: []\n# The end\n",
		},
		{
			"no tours yet",
			"title: Test # mine\nscopes: [definition]\n",
			addTour,
			"title: Test # mine\nscopes: [definition]\ntours:\n  - name: New\n    guides: []\n",
		},
		{
			"unknown fields",
			"title: Test # mine\nadherences: [strict]\nscopes: [definition]\ntours: []\n",
			addTour,
			"title: Test # mine\nscopes: [definition]\ntours:\n  - name: New\n    guides: []\n",
		},
		{
			// Dropping the unknown field on its own would leave scopes pointing at nothing.
			"anchor in an unknown field",
			"base: &base [definition]\ntitle: Test # mine\nscopes: *base\n",
			addTour,
			"title: Test\ndescription: \"\"\nscopes:\n  - definition\nrelaxed_subguides: false\nstrict_coverage: false\nrequire_subguides: false\ntours:\n  - name: New\n    guides: []\n",
		},
		{
			// Dropping the merge key on its own would lose the title without an error.
			"merge key",
			"base: &base\n  title: Test\n<<: *base\nscopes: [definition] # mine\n",
			addTour,
			"title: Test\ndescription: \"\"\nscopes:\n  - definition\nrelaxed_subguides: false\nstrict_coverage: false\nrequire_subguides: false\ntours:\n  - name: New\n    guides: []\n",
		},
		{
			"alias to a changed field",
			"title: &title Test # mine\ndescription: *title\nscopes: [definition]\n",
			setTitle,
			"title: Changed\ndescription: Test\nscopes:\n  - definition\nrelaxed_subguides: false\nstrict_coverage: false\nrequire_subguides: false\ntours: []\n",
		},
		{
			"changed text and constraints",
			"# The name\ntitle: 'Test' # short\n# The text\ndescription: |\n  Two\n  lines\nscopes: [definition]\nstrict_coverage: true # for now\nrequire_subguides: true\n",
			func(in *ManifestInputDTO) { in.Title, in.StrictCoverage = "Changed", false },
			"# The name\ntitle: Changed # short\n# The text\ndescription: |\n  Two\n  lines\nscopes: [definition]\nstrict_coverage: false # for now\nrequire_subguides: true\n",
		},
		{
			"cleared text",
			"title: Test\ndescription: Old # mine\nscopes: [definition]\n",
			func(in *ManifestInputDTO) { in.Description = "" },
			"title: Test\ndescription: \"\" # mine\nscopes: [definition]\n",
		},
		{
			"cleared tours",
			"title: Test\nscopes: [definition]\n# Reading orders\ntours:\n  - name: Old\n    guides: [Guide]\n",
			func(in *ManifestInputDTO) { in.Tours = nil },
			"title: Test\nscopes: [definition]\n# Reading orders\ntours: []\n",
		},
		{
			"cleared tours with a comment beside the name",
			"title: Test\nscopes: [definition]\ntours: # reading orders\n  - name: Old\n    guides: [Guide]\n",
			func(in *ManifestInputDTO) { in.Tours = nil },
			"title: Test\nscopes: [definition]\ntours: [] # reading orders\n",
		},
		{
			// The YAML library puts a blank line after folded text.
			"folded description",
			"title: Test\ndescription: >\n  One line.\nscopes: [definition] # mine\n",
			setTitle,
			"title: Changed\ndescription: >\n  One line.\n\nscopes: [definition] # mine\n",
		},
		{
			"changed lists",
			"format: 4\ntitle: Test\n# Main one first\nsubjects: [Law, 'Arts'] # agreed\nscopes: # from small to large\n  # the smallest\n  - definition\n  - \"description\" # one idea\n  - lesson\n",
			func(in *ManifestInputDTO) {
				in.Subjects = []string{"Arts", "History"}
				in.Scopes = []string{"definition", "description", "explanation"}
			},
			"format: 4\ntitle: Test\n# Main one first\nsubjects: ['Arts', History] # agreed\nscopes: # from small to large\n  # the smallest\n  - definition\n  - \"description\" # one idea\n  - explanation\n",
		},
		{
			"changed source",
			"format: 3\ntitle: Test\nsources:\n  # the main one\n  - {title: Book, by: Ada}\n  # the other\n  - title: Site # old\n    url: https://example.com\nscopes: [definition]\n",
			func(in *ManifestInputDTO) {
				in.Sources = []SourceDTO{{Title: "Book", By: "Ada"}, {Title: "Site", URL: "https://example.org"}}
			},
			"format: 3\ntitle: Test\nsources:\n  # the main one\n  - {title: Book, by: Ada}\n  - title: Site\n    url: https://example.org\nscopes: [definition]\n",
		},
		{
			"changed and reordered tours",
			"title: Test\nscopes: [definition]\ntours:\n  # one\n  - name: A\n    guides: [Guide]\n  # two\n  - name: B # short\n    guides: [Guide, Other]\n",
			func(in *ManifestInputDTO) {
				in.Tours = []TourDTO{in.Tours[1], {Name: "A", Guides: []string{"Other"}}}
			},
			"title: Test\nscopes: [definition]\ntours:\n  # two\n  - name: B # short\n    guides: [Guide, Other]\n  - name: A\n    guides:\n      - Other\n",
		},
		{
			"comment on an empty list",
			"title: Test\nscopes: [definition]\ntours: [] # none yet\n",
			addTour,
			"title: Test\nscopes: [definition]\ntours: # none yet\n  - name: New\n    guides: []\n",
		},
		{
			"added fields go in order and raise the format",
			"title: Test # mine\nscopes: [definition] # just one\n",
			func(in *ManifestInputDTO) { in.Authors, in.RequireSubguides = []string{"Ada"}, true },
			"format: 2\ntitle: Test # mine\nauthors: [Ada]\nscopes: [definition] # just one\nrequire_subguides: true\n",
		},
		{
			"cleared optional field",
			"format: 2\ntitle: Test # mine\n# Who made it\nauthors: [Ada]\nscopes: [definition]\n",
			func(in *ManifestInputDTO) { in.Authors = []string{} },
			"format: 2\ntitle: Test # mine\nscopes: [definition]\n",
		},
		{
			"different order",
			"tours: [] # none\nscopes: [definition]\ntitle: Test\n",
			setTitle,
			"tours: [] # none\nscopes: [definition]\ntitle: Changed\n",
		},
		{
			"four spaces",
			"title: Test\nscopes:\n    - definition # mine\n",
			setTitle,
			"title: Changed\nscopes:\n    - definition # mine\n",
		},
		{
			"empty values",
			"title: Test\ndescription:\nscopes: [definition]\ntours:\n",
			setTitle,
			"title: Changed\ndescription:\nscopes: [definition]\ntours:\n",
		},
		{
			"nothing changed",
			"# Mine\n\ntitle:   Test\n\nscopes:\n- definition\n",
			func(*ManifestInputDTO) {},
			"# Mine\n\ntitle:   Test\n\nscopes:\n- definition\n",
		},
		{
			"nothing changed beside an unknown field",
			"title: Test # mine\nadherences: [strict]\nscopes: [definition]\n",
			func(*ManifestInputDTO) {},
			"title: Test # mine\nscopes: [definition]\n",
		},
		{
			"unknown fields in tours and sources",
			"format: 3\ntitle: Test\nsources:\n  # the main one\n  - title: Book # old\n    isbn: 1\nscopes: [definition]\ntours:\n  # one\n  - id: a\n    name: A # short\n    description: Text\n    guides: [Guide]\n",
			setTitle,
			"format: 3\ntitle: Changed\nsources:\n  # the main one\n  - title: Book # old\nscopes: [definition]\ntours:\n  # one\n  - name: A # short\n    guides: [Guide]\n",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := writeCommentGraph(t, tt.manifest)
			before, err := Load(dir)
			if err != nil {
				t.Fatal(err)
			}
			input := settingsOf(before)
			tt.edit(&input)
			res, err := UpdateManifest(dir, input)
			if err != nil || !res.Saved {
				t.Fatalf("UpdateManifest failed: res=%+v err=%v", res, err)
			}

			got := readManifestFile(t, dir)
			if got != tt.want {
				t.Errorf("got:\n%s\nwant:\n%s", got, tt.want)
			}
			// The next save starts from this revision.
			if res.Graph.ManifestRevision != revision.Of([]byte(got)) {
				t.Error("the returned revision isn't the one of the saved file")
			}
		})
	}
}

func TestRenameAndDeleteKeepTheRestOfTheManifest(t *testing.T) {
	const start = "# Mine\ntitle: \"Test\" # shown\nscopes: [definition]\n# Reading orders\ntours:\n    # for everyone\n    - name: All\n      guides: [Guide, Other]\n    # short\n    - name: One # just this\n      guides: [Other]\n"
	const rest = "    # short\n    - name: One # just this\n      guides: [Other]\n"
	const top = "# Mine\ntitle: \"Test\" # shown\nscopes: [definition]\n# Reading orders\ntours:\n"

	t.Run("rename", func(t *testing.T) {
		dir := writeCommentGraph(t, start)
		snap, err := LoadSnapshot(dir)
		if err != nil {
			t.Fatal(err)
		}
		plan, err := PlanRename(snap, "Guide", "Renamed")
		if err != nil {
			t.Fatal(err)
		}
		res, err := ExecuteRename(dir, snap, plan, "Renamed")
		if err != nil || !res.Saved {
			t.Fatalf("ExecuteRename failed: res=%+v err=%v", res, err)
		}
		checkSavedManifest(t, dir, res, top+"    - name: All\n      guides:\n        - Renamed\n        - Other\n"+rest)
	})

	t.Run("delete", func(t *testing.T) {
		dir := writeCommentGraph(t, start)
		snap, err := LoadSnapshot(dir)
		if err != nil {
			t.Fatal(err)
		}
		plan, err := PlanDelete(snap, "Guide", true)
		if err != nil {
			t.Fatal(err)
		}
		res, err := ExecuteDelete(dir, snap, plan)
		if err != nil || !res.Saved {
			t.Fatalf("ExecuteDelete failed: res=%+v err=%v", res, err)
		}
		checkSavedManifest(t, dir, res, top+"    - name: All\n      guides:\n        - Other\n"+rest)
	})
}

func checkSavedManifest(t *testing.T, dir string, res *GraphMutationResultDTO, want string) {
	t.Helper()
	got := readManifestFile(t, dir)
	if got != want {
		t.Errorf("got:\n%s\nwant:\n%s", got, want)
	}
	if res.Graph.ManifestRevision != revision.Of([]byte(got)) {
		t.Error("the returned revision isn't the one of the saved file")
	}
}
