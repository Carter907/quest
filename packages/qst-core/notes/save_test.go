package notes

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/revision"
)

func writeNote(t *testing.T, dir string, name string, content string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func readFile(t *testing.T, dir string, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestSaveKeepsHandEdits(t *testing.T) {
	tests := []struct {
		name, before, after string
	}{
		{"other fields and comments", "---\n# mine\nlevel: 2 # of 5\ndescription: Old # note\n---\nOld text\n",
			"---\n# mine\nlevel: 2 # of 5\ndescription: 'New: one' # note\n---\n\nNew text\n"},
		{"no description", "---\nlevel: 2\n---\nOld\n", "---\nlevel: 2\ndescription: 'New: one'\n---\n\nNew text\n"},
		{"no frontmatter", "Old\n", "---\ndescription: 'New: one'\n---\n\nNew text\n"},
		{"empty frontmatter", "---\n---\nOld\n", "---\ndescription: 'New: one'\n---\n\nNew text\n"},
		{"Windows line endings", "\ufeff---\r\nlevel: 2\r\ndescription: Old\r\n---\r\nOld\r\n", "---\nlevel: 2\ndescription: 'New: one'\n---\n\nNew text\n"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			writeNote(t, dir, "sam.md", tt.before)
			old, err := Read(dir, "learner", "sam")
			if err != nil {
				t.Fatal(err)
			}
			saved, err := Save(dir, "learner", Input{Name: "sam", Description: " New:\n one ", Text: "\nNew text\n\n", BaseRevision: old.Revision})
			if err != nil {
				t.Fatal(err)
			}
			if got := readFile(t, dir, "sam.md"); got != tt.after {
				t.Errorf("file = %q\nwant   %q", got, tt.after)
			}
			if reread, err := Read(dir, "learner", "sam"); err != nil || *reread != *saved || saved.Description != "New: one" || saved.Text != "New text" {
				t.Errorf("saved %+v, reread %+v, %v", saved, reread, err)
			}
		})
	}
}

func TestSaveRefusals(t *testing.T) {
	dir := t.TempDir()
	writeNote(t, dir, "Sam.md", "Old")
	writeNote(t, dir, "broken.md", "---\nno end\n")
	outside := t.TempDir()
	writeNote(t, outside, "secret.md", "secret")
	linked := os.Symlink(filepath.Join(outside, "secret.md"), filepath.Join(dir, "linked.md")) == nil

	tests := []struct {
		name  string
		input Input
		want  string
	}{
		{"name in use", Input{Name: "Sam"}, "already exists"},
		{"name in use in another case", Input{Name: "sAM"}, "already exists"},
		{"unreadable note", Input{Name: "broken"}, "already exists"},
		{"no name", Input{Name: " "}, "cannot be empty"},
		{"path", Input{Name: "../x"}, "invalid filename"},
		{"hidden", Input{Name: ".x"}, "cannot start with"},
		{"reserved on Windows", Input{Name: "con"}, "reserved filename on Windows"},
		{"no description", Input{Name: "x", Description: " \n"}, "description cannot be empty"},
		{"no text", Input{Name: "x", Text: "\n"}, "text cannot be empty"},
		{"edit of a missing note", Input{Name: "gone", BaseRevision: "abc"}, "not found"},
		{"edit through a path", Input{Name: "../" + filepath.Base(outside) + "/secret", BaseRevision: revision.Of([]byte("secret"))}, "not found"},
	}
	if linked {
		tests = append(tests,
			struct {
				name  string
				input Input
				want  string
			}{"create over a link", Input{Name: "linked"}, "already exists"},
			struct {
				name  string
				input Input
				want  string
			}{"edit through a link", Input{Name: "linked", BaseRevision: revision.Of([]byte("secret"))}, "not found"})
	}
	before, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if tt.input.Description == "" {
				tt.input.Description = "d"
			}
			if tt.input.Text == "" {
				tt.input.Text = "t"
			}
			if _, err := Save(dir, "learner", tt.input); err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Errorf("got error %v, want one with %q", err, tt.want)
			}
		})
	}
	after, err := os.ReadDir(dir)
	if err != nil || len(after) != len(before) || readFile(t, dir, "Sam.md") != "Old" || readFile(t, outside, "secret.md") != "secret" {
		t.Errorf("a refused save changed a file: %v, %v", after, err)
	}
}

func TestOnlyOneSimultaneousSaveWins(t *testing.T) {
	dir := t.TempDir()
	race := func(base string, isConflict func(error) bool) {
		t.Helper()
		var wg sync.WaitGroup
		errs := make([]error, 20)
		for i := range errs {
			wg.Go(func() {
				_, errs[i] = Save(dir, "learner", Input{Name: "sam", Description: "d", Text: fmt.Sprintf("%s by %d", base, i), BaseRevision: base})
			})
		}
		wg.Wait()
		won := 0
		for _, err := range errs {
			if err == nil {
				won++
			} else if !isConflict(err) {
				t.Errorf("unexpected error: %v", err)
			}
		}
		if won != 1 {
			t.Errorf("%d saves succeeded, want 1", won)
		}
	}
	race("", func(err error) bool { return strings.Contains(err.Error(), "already exists") })
	created, err := Read(dir, "learner", "sam")
	if err != nil {
		t.Fatal(err)
	}
	race(created.Revision, func(err error) bool { return errors.Is(err, revision.ErrChanged) })
}

func TestDelete(t *testing.T) {
	dir := t.TempDir()
	writeNote(t, dir, "Sam.md", "Old")
	writeNote(t, dir, "Ada.md", "Ada")
	outside := t.TempDir()
	writeNote(t, outside, "secret.md", "secret")
	secret := revision.Of([]byte("secret"))
	if err := os.Symlink(filepath.Join(outside, "secret.md"), filepath.Join(dir, "linked.md")); err == nil {
		if err := Delete(dir, "learner", "linked", secret); !errors.Is(err, ErrNotFound) {
			t.Errorf("link: %v", err)
		}
	}
	read, err := Read(dir, "learner", "Sam")
	if err != nil {
		t.Fatal(err)
	}

	writeNote(t, dir, "Sam.md", "New")
	for name, base := range map[string]string{"changed": read.Revision, "never read": ""} {
		if err := Delete(dir, "learner", "Sam", base); !errors.Is(err, revision.ErrChanged) || readFile(t, dir, "Sam.md") != "New" {
			t.Errorf("%s: %v", name, err)
		}
	}
	for _, name := range []string{"gone", "../" + filepath.Base(outside) + "/secret"} {
		if err := Delete(dir, "learner", name, secret); !errors.Is(err, ErrNotFound) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if err := Delete(filepath.Join(dir, "missing"), "learner", "Sam", read.Revision); !errors.Is(err, ErrNotFound) {
		t.Errorf("missing folder: %v", err)
	}

	if err := Delete(dir, "learner", "Sam", revision.Of([]byte("New"))); err != nil {
		t.Fatal(err)
	}
	if _, err := Read(dir, "learner", "Sam"); !errors.Is(err, ErrNotFound) {
		t.Errorf("still there: %v", err)
	}
	if readFile(t, dir, "Ada.md") != "Ada" || readFile(t, outside, "secret.md") != "secret" {
		t.Error("deleted something else")
	}
}
