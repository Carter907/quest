package workspace

import (
	"errors"
	"maps"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/journal"
	"github.com/Carter907/quest/packages/qst-core/practice"
)

// setupChangeWorkspace adds a quiz, a curriculum, a plan and progress that name def_b to the usual test graph.
func setupChangeWorkspace(t *testing.T) string {
	t.Helper()
	dir := setupCascadeWorkspace(t)
	temp := t.TempDir()
	t.Setenv("TMPDIR", temp)
	t.Setenv("TMP", temp) // for Windows
	if err := os.Remove(filepath.Join(dir, ".practice_history.json")); err != nil && !os.IsNotExist(err) {
		t.Fatal(err)
	}
	writeFile(t, dir, "quizzes/set/beta.yaml", strings.Replace(deleteQuizYAML, "  - id: b-in-quiz\n    guide_id: def_b\n", "  - guide_id: def_b\n", 1))
	writeFile(t, dir, "curriculums/core-track.yaml", `# Track comment
id: core-track # keep
title: Core
units:
  - id: u1
    title: Unit 1
    guides: [def_a, def_b]
    quizzes: [set/beta]
    readings:
      - url: https://example.com # no title, so building the file again would drop it
`)
	writeFile(t, dir, ".plans/course.md", "---\ndescription: d\nguides: [def_a, def_b, later]\napproved_guides: [def_b]\n---\n\nWrite def_b.\n")
	writeFile(t, dir, "images/note.txt", "untouched")
	for _, record := range []func() error{
		func() error { return practice.RecordAttempt(dir, "Q_A1", "def_a", true) },
		func() error { return practice.RecordAttempt(dir, "Q_B1", "def_b", true) },
		func() error { return practice.RecordQuizAttempt(dir, "set/beta", "set/beta__1", true) },
		func() error {
			_, err := practice.SetCurriculumCheck(dir, "core-track::u1::quiz::set/beta", true)
			return err
		},
		func() error {
			_, err := practice.SetCurriculumCheck(dir, "core-track::u1::guide::def_b", true)
			return err
		},
	} {
		if err := record(); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

// apply previews a change, checks that the preview changed nothing, and then makes the change. It returns the files
// before and after.
func apply(t *testing.T, dir string, change Change) (preview *ChangePreview, before, after map[string]string) {
	t.Helper()
	before = readFiles(t, dir)
	preview, err := PreviewChange(dir, change)
	if err != nil {
		t.Fatal(err)
	}
	if !maps.Equal(before, readFiles(t, dir)) {
		t.Fatal("the preview changed files")
	}
	if done, err := ApplyChange(dir, change, preview.Token); err != nil || !reflect.DeepEqual(done, preview) {
		t.Fatalf("done = %+v, %v, want %+v", done, err, preview)
	}
	after = readFiles(t, dir)

	// The preview must name exactly the files that differ.
	var want []string
	for name := range before {
		if _, ok := after[name]; !ok && change.Action == "delete" {
			want = append(want, "delete "+name)
		} else if ok && before[name] != after[name] {
			want = append(want, "change "+name)
		} else if !ok {
			for created := range after {
				if _, ok := before[created]; !ok {
					want = append(want, "rename "+name+" to "+created)
				}
			}
		}
	}
	if got := slices.Sorted(slices.Values(preview.Files)); !slices.Equal(got, slices.Sorted(slices.Values(want))) {
		t.Errorf("files = %q, want %q", got, want)
	}
	if entries, err := os.ReadDir(os.TempDir()); err != nil || len(entries) > 0 {
		t.Errorf("left copies behind: %v, %v", entries, err)
	}
	return preview, before, after
}

func wantEffects(t *testing.T, got []string, want ...string) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Errorf("effects:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}

func TestChangeRenamesGuide(t *testing.T) {
	dir := setupChangeWorkspace(t)
	preview, _, after := apply(t, dir, Change{Action: "rename", Kind: "guide", Names: []string{"def_b"}, NewName: "Beta"})
	wantEffects(t, preview.Effects,
		`updates a link: guide "desc_parent", sub-guide "def_b" for "3-4"`,
		`updates a link: tour "Main Tour", guide "def_b"`,
		`updates a link: quiz "set/beta", related guide "def_b"`,
		`updates a link: quiz "set/beta", guide "def_b" of question "set/beta__1"`,
		`updates a link: curriculum "core-track", guide "def_b" in unit "u1"`,
		`updates the guide of practice questions (1): Q_B1`,
		`leaves "def_b" in plan "course", which may need an edit`)
	if len(preview.NewProblems) != 0 {
		t.Errorf("new problems = %q", preview.NewProblems)
	}
	if got := after[".plans/course.md"]; !strings.Contains(got, "guides:\n  - def_a\n  - Beta\n  - later\n") || !strings.Contains(got, "approved_guides:\n  - Beta\n") {
		t.Errorf("plan = %s", got)
	}
	if got := after[".practice_history.json"]; strings.Contains(got, "def_b") || !strings.Contains(got, "::guide::Beta") {
		t.Errorf("progress = %s", got)
	}
}

func TestChangeDeletesGuides(t *testing.T) {
	dir := setupChangeWorkspace(t)
	// desc_single has no other sub-guide, so def_a can go only with it. The order given shouldn't matter.
	_, err := PreviewChange(dir, Change{Action: "delete", Kind: "guide", Names: []string{"def_a"}})
	if err == nil || !strings.Contains(err.Error(), "desc_single") {
		t.Errorf("err = %v", err)
	}
	preview, _, after := apply(t, dir, Change{Action: "delete", Kind: "guide", Names: []string{"def_a", "desc_single"}})
	wantEffects(t, preview.Effects,
		`removes a link: guide "def_b", prerequisite "def_a"`,
		`removes a link: guide "desc_parent", sub-guide "def_a" for "1-2"`,
		`removes a link: tour "Main Tour", guide "def_a"`,
		`removes a link: quiz "set/beta", related guide "def_a"`,
		`removes a link: curriculum "core-track", guide "def_a" in unit "u1"`,
		`deletes practice questions (1): Q_A1`,
		`deletes saved progress (1 answered questions or checkmarks)`,
		`leaves "def_a" in plan "course", which may need an edit`)
	if strings.Contains(after["items.yaml"], "Q_A1") || !strings.Contains(after["items.yaml"], "Q_B1") {
		t.Errorf("questions = %s", after["items.yaml"])
	}
}

func TestChangeDeletesQuestion(t *testing.T) {
	dir := setupChangeWorkspace(t)
	preview, _, after := apply(t, dir, Change{Action: "delete", Kind: "question", Names: []string{"Q_B1"}})
	wantEffects(t, preview.Effects, "deletes practice questions (1): Q_B1", "deletes saved progress (1 answered questions or checkmarks)")
	if strings.Contains(after["items.yaml"]+after[".practice_history.json"], "Q_B1") {
		t.Error("the question or its progress is still there")
	}
}

func TestChangeRenamesQuiz(t *testing.T) {
	dir := setupChangeWorkspace(t)
	preview, before, after := apply(t, dir, Change{Action: "rename", Kind: "quiz", Names: []string{"set/beta"}, NewName: "betas"})
	wantEffects(t, preview.Effects, `updates a link: curriculum "core-track", quiz "set/beta" in unit "u1"`)

	// Its question was numbered from the old ID, which progress is saved under.
	want := "id: betas\n" + strings.Replace(strings.TrimPrefix(before["quizzes/set/beta.yaml"], "# Quiz comment\n"), "  - guide_id: def_b\n", "  - id: set/beta__1\n    guide_id: def_b\n", 1)
	if got := after["quizzes/set/betas.yaml"]; strings.Replace(got, "# Quiz comment\n", "", 1) != want || got == want {
		t.Errorf("quiz:\n%s\nwant, with its comment:\n%s", got, want)
	}
	records, err := practice.GetQuizHistory(dir)
	record := records[practice.QuizRecordKey("betas", "set/beta__1")]
	if err != nil || record.Attempts != 1 || record.QuizID != "betas" {
		t.Errorf("progress = %+v, %v", record, err)
	}
	if !strings.Contains(after[".practice_history.json"], "core-track::u1::quiz::betas") {
		t.Errorf("progress = %s", after[".practice_history.json"])
	}
}

func TestChangeDeletesQuiz(t *testing.T) {
	dir := setupChangeWorkspace(t)
	preview, _, after := apply(t, dir, Change{Action: "delete", Kind: "quiz", Names: []string{"set/beta"}})
	wantEffects(t, preview.Effects, `removes a link: curriculum "core-track", quiz "set/beta" in unit "u1"`,
		"deletes saved progress (2 answered questions or checkmarks)")
	if strings.Contains(after["curriculums/core-track.yaml"]+after[".practice_history.json"], "beta") {
		t.Error("something still names the quiz")
	}
}

func TestChangeRenamesAndDeletesCurriculum(t *testing.T) {
	dir := setupChangeWorkspace(t)
	preview, before, after := apply(t, dir, Change{Action: "rename", Kind: "curriculum", Names: []string{"core-track"}, NewName: "basics"})
	wantEffects(t, preview.Effects)
	// Nothing but the ID changes, not even the incomplete reading or the comments.
	if got, want := after["curriculums/basics.yaml"], strings.Replace(before["curriculums/core-track.yaml"], "id: core-track", "id: basics", 1); got != want {
		t.Errorf("curriculum:\n%s\nwant:\n%s", got, want)
	}
	if got := after[".practice_history.json"]; strings.Contains(got, "core-track") || !strings.Contains(got, "basics::u1::guide::def_b") {
		t.Errorf("progress = %s", got)
	}
	preview, _, _ = apply(t, dir, Change{Action: "delete", Kind: "curriculum", Names: []string{"basics"}})
	wantEffects(t, preview.Effects, "deletes saved progress (2 answered questions or checkmarks)")
}

func TestChangeKeepsNotes(t *testing.T) {
	write := func(t *testing.T) string {
		dir := setupChangeWorkspace(t)
		for _, note := range []journal.Note{
			{GuideID: "def_b", Text: "first", Passages: []journal.Passage{{Start: 1, End: 1, Quote: "q"}}},
			{GuideID: "def_b", Text: "second"},
			{GuideID: "def_a", Text: "third"},
		} {
			if _, err := journal.Save(dir, note); err != nil {
				t.Fatal(err)
			}
		}
		return dir
	}
	wantCounts := func(t *testing.T, dir string, want map[string]int) {
		t.Helper()
		if got, err := journal.CountByGuide(dir); err != nil || !maps.Equal(got, want) {
			t.Errorf("notes = %v, %v, want %v", got, err, want)
		}
	}

	t.Run("rename", func(t *testing.T) {
		dir := write(t)
		preview, _, _ := apply(t, dir, Change{Action: "rename", Kind: "guide", Names: []string{"def_b"}, NewName: "Beta"})
		if want := "updates the guide of the reader's notes (2)"; !slices.Contains(preview.Effects, want) {
			t.Errorf("effects = %q, want %q", preview.Effects, want)
		}
		wantCounts(t, dir, map[string]int{"Beta": 2, "def_a": 1})
	})
	t.Run("delete", func(t *testing.T) {
		dir := write(t)
		preview, before, after := apply(t, dir, Change{Action: "delete", Kind: "guide", Names: []string{"def_b"}})
		if want := "keeps the reader's notes (2), without their guide"; !slices.Contains(preview.Effects, want) {
			t.Errorf("effects = %q, want %q", preview.Effects, want)
		}
		if before[journal.FileName] != after[journal.FileName] {
			t.Errorf("notes = %s", after[journal.FileName])
		}
	})
	t.Run("in the editor", func(t *testing.T) {
		dir := write(t)
		if preview, err := PreviewDeleteGuide(dir, "def_b", true); err != nil || preview.NoteCount != 2 {
			t.Errorf("preview = %+v, %v", preview, err)
		}
		if res, err := DeleteGuide(dir, "def_b", DeleteGuideOptions{UnlinkReferences: true, ItemAction: "delete"}); err != nil || !res.Saved {
			t.Fatalf("delete = %+v, %v", res, err)
		}
		if res, err := RenameGuide(dir, "def_a", "Alpha"); err != nil || !res.Saved {
			t.Fatalf("rename = %+v, %v", res, err)
		}
		wantCounts(t, dir, map[string]int{"def_b": 2, "Alpha": 1})
	})
}

func TestChangeTokenExpires(t *testing.T) {
	change := Change{Action: "delete", Kind: "question", Names: []string{"Q_B1"}}
	for name, edit := range map[string]func(t *testing.T, dir string){
		"guide edited": func(t *testing.T, dir string) { writeFile(t, dir, "desc_single.md", "changed") },
		"quiz added":   func(t *testing.T, dir string) { writeFile(t, dir, "quizzes/new.yaml", deleteQuizYAML) },
		"plan edited":  func(t *testing.T, dir string) { writeFile(t, dir, ".plans/course.md", "changed") },
		"question practised": func(t *testing.T, dir string) {
			if err := practice.RecordAttempt(dir, "Q_B1", "def_b", false); err != nil {
				t.Fatal(err)
			}
		},
		"note written": func(t *testing.T, dir string) {
			if _, err := journal.Save(dir, journal.Note{GuideID: "def_b", Text: "x"}); err != nil {
				t.Fatal(err)
			}
		},
	} {
		t.Run(name, func(t *testing.T) {
			dir := setupChangeWorkspace(t)
			preview, err := PreviewChange(dir, change)
			if err != nil {
				t.Fatal(err)
			}
			edit(t, dir)
			before := readFiles(t, dir)
			if _, err := ApplyChange(dir, change, preview.Token); !errors.Is(err, ErrOutdatedPreview) {
				t.Errorf("err = %v", err)
			}
			if !maps.Equal(before, readFiles(t, dir)) {
				t.Error("files changed")
			}
		})
	}

	dir := setupChangeWorkspace(t)
	preview, err := PreviewChange(dir, change)
	if err != nil {
		t.Fatal(err)
	}
	for _, other := range []Change{
		{Action: "delete", Kind: "question", Names: []string{"Q_A1"}},
		{Action: "delete", Kind: "question", Names: []string{"Q_A1", "Q_B1"}},
		{Action: "delete", Kind: "quiz", Names: []string{"set/beta"}},
	} {
		if _, err := ApplyChange(dir, other, preview.Token); !errors.Is(err, ErrOutdatedPreview) {
			t.Errorf("%+v: err = %v", other, err)
		}
	}
	if _, err := ApplyChange(dir, change, ""); !errors.Is(err, ErrOutdatedPreview) {
		t.Errorf("no token: err = %v", err)
	}
	// A file that no change can affect doesn't matter.
	writeFile(t, dir, "images/note.txt", "new")
	if _, err := ApplyChange(dir, change, preview.Token); err != nil {
		t.Error(err)
	}
}

func TestChangeRefusals(t *testing.T) {
	dir := setupChangeWorkspace(t)
	writeFile(t, dir, "quizzes/set/other.yaml", deleteQuizYAML)
	before := readFiles(t, dir)
	for _, tt := range []struct {
		change Change
		want   string
	}{
		{Change{"move", "guide", []string{"def_b"}, ""}, "unknown action"},
		{Change{"delete", "tour", []string{"Main Tour"}, ""}, "unknown kind"},
		{Change{"delete", "guide", []string{" "}, ""}, "needs a name"},
		{Change{"delete", "guide", []string{"def_b"}, "x"}, "doesn't take a new name"},
		{Change{"delete", "guide", []string{"def_b", "gone"}, ""}, `"gone" not found`},
		{Change{"delete", "question", []string{"gone"}, ""}, `"gone" not found`},
		{Change{"delete", "quiz", []string{"gone"}, ""}, `"gone" not found`},
		{Change{"delete", "curriculum", []string{"gone"}, ""}, `"gone" not found`},
		{Change{"rename", "question", []string{"Q_B1"}, "Q_B2"}, "progress is saved under it"},
		{Change{"rename", "guide", []string{"def_a", "def_b"}, "x"}, "one name"},
		{Change{"rename", "guide", []string{"def_b"}, ""}, "one name"},
		{Change{"rename", "guide", []string{"def_b"}, "DEF_A"}, "conflicts with existing guide"},
		{Change{"rename", "guide", []string{"def_b"}, "a/b"}, "invalid filename"},
		{Change{"rename", "quiz", []string{"set/beta"}, "../out"}, "invalid filename"},
		{Change{"rename", "quiz", []string{"set/beta"}, "other"}, "already exists"},
		{Change{"rename", "curriculum", []string{"core-track"}, "a::b"}, "cannot contain"},
	} {
		_, err := PreviewChange(dir, tt.change)
		if err == nil || !strings.Contains(err.Error(), tt.want) || strings.Contains(err.Error(), "quest-change-") {
			t.Errorf("%+v: err = %v, want %q", tt.change, err, tt.want)
		}
	}
	if !maps.Equal(before, readFiles(t, dir)) {
		t.Error("files changed")
	}

	// Errors name the graph's files, not the copy's.
	writeFile(t, dir, "quizzes/broken.yaml", "items: [")
	_, err := PreviewChange(dir, Change{"delete", "guide", []string{"def_b"}, ""})
	if err == nil || !strings.HasPrefix(filepath.ToSlash(err.Error()), "failed to parse quiz quizzes/broken.yaml") {
		t.Errorf("err = %v", err)
	}
}

// The copy that a preview works on doesn't hold every file, so the new name can be taken without it noticing.
func TestChangeDoesNotReplaceOtherFiles(t *testing.T) {
	dir := setupChangeWorkspace(t)
	if err := os.Mkdir(filepath.Join(dir, "01_Core", "Beta.md"), 0o755); err != nil {
		t.Fatal(err)
	}
	_, err := PreviewChange(dir, Change{Action: "rename", Kind: "guide", Names: []string{"def_b"}, NewName: "Beta"})
	if err == nil || !strings.Contains(err.Error(), "01_Core/Beta.md already exists") {
		t.Errorf("err = %v", err)
	}
}

// Names that differ only in case are the same file on Windows and macOS.
func TestChangeRenamesOnlyCase(t *testing.T) {
	for kind, names := range map[string][2]string{"guide": {"def_b", "Def_B"}, "quiz": {"set/beta", "Beta"}, "curriculum": {"core-track", "Core-Track"}} {
		dir := setupChangeWorkspace(t)
		_, _, after := apply(t, dir, Change{Action: "rename", Kind: kind, Names: []string{names[0]}, NewName: names[1]})
		if !slices.ContainsFunc(slices.Collect(maps.Keys(after)), func(name string) bool { return strings.Contains(name, names[1]+".") }) {
			t.Errorf("%s: files = %q", kind, slices.Sorted(maps.Keys(after)))
		}
	}
}

// Linux allows two files whose names differ only in case, so one must not replace the other.
func TestChangeKeepsFileThatDiffersInCase(t *testing.T) {
	dir := setupChangeWorkspace(t)
	writeFile(t, dir, "quizzes/set/Beta.yaml", "id: other\n"+deleteQuizYAML)
	writeFile(t, dir, "curriculums/Core-Track.yaml", "id: other\ntitle: Other\nunits: []\n")
	if len(readFiles(t, dir)) != len(readFiles(t, setupChangeWorkspace(t)))+2 {
		t.Skip("names that differ only in case are the same file here")
	}
	for _, change := range []Change{
		{Action: "rename", Kind: "quiz", Names: []string{"set/beta"}, NewName: "Beta"},
		{Action: "rename", Kind: "curriculum", Names: []string{"core-track"}, NewName: "Core-Track"},
	} {
		if _, err := PreviewChange(dir, change); err == nil || !strings.Contains(err.Error(), "already exists") {
			t.Errorf("%+v: err = %v", change, err)
		}
	}
}

// If one file can't be written, the ones written before it are put back.
func TestChangePutsFilesBack(t *testing.T) {
	dir := setupChangeWorkspace(t)
	change := Change{Action: "rename", Kind: "guide", Names: []string{"def_b"}, NewName: "Beta"}
	preview, err := PreviewChange(dir, change)
	if err != nil {
		t.Fatal(err)
	}
	before := readFiles(t, dir)
	readOnly := filepath.Join(dir, "quizzes", "set", "beta.yaml") // the last file to be written
	if err := os.Chmod(readOnly, 0o444); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(readOnly, 0o644) })
	if f, err := os.OpenFile(readOnly, os.O_WRONLY, 0); err == nil {
		_ = f.Close()
		t.Skip("this user can write to read-only files")
	}
	if _, err := ApplyChange(dir, change, preview.Token); err == nil || !strings.Contains(err.Error(), "nothing was changed") {
		t.Errorf("err = %v", err)
	}
	if after := readFiles(t, dir); !maps.Equal(before, after) {
		t.Errorf("files changed: %v", after)
	}
}

func TestChangeDoesNotFollowLinks(t *testing.T) {
	dir := setupChangeWorkspace(t)
	outside := t.TempDir()
	writeFile(t, outside, "extra.md", "---\nscope: definition\nprerequisites: [def_b]\n---\n# Extra\n")
	if err := os.Symlink(filepath.Join(outside, "extra.md"), filepath.Join(dir, "extra.md")); err != nil {
		t.Skip("links aren't available:", err)
	}
	for _, change := range []Change{
		{Action: "rename", Kind: "guide", Names: []string{"def_b"}, NewName: "Beta"},
		{Action: "delete", Kind: "guide", Names: []string{"extra"}},
	} {
		if _, err := PreviewChange(dir, change); err == nil || !strings.Contains(err.Error(), "extra.md is a link") {
			t.Errorf("%+v: err = %v", change, err)
		}
	}
	// A graph that is itself opened through a link works.
	if err := os.Remove(filepath.Join(dir, "extra.md")); err != nil {
		t.Fatal(err)
	}
	linked := filepath.Join(outside, "graph")
	if err := os.Symlink(dir, linked); err != nil {
		t.Fatal(err)
	}
	change := Change{Action: "delete", Kind: "question", Names: []string{"Q_B1"}}
	preview, err := PreviewChange(linked, change)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := ApplyChange(linked, change, preview.Token); err != nil {
		t.Error(err)
	}
}
