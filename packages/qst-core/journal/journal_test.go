package journal

import (
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/revision"
)

func save(t *testing.T, dir string, note Note) Note {
	t.Helper()
	saved, err := Save(dir, note)
	if err != nil {
		t.Fatal(err)
	}
	return *saved
}

func all(t *testing.T, dir string) map[string]Note {
	t.Helper()
	notes, err := All(dir)
	if err != nil {
		t.Fatal(err)
	}
	return notes
}

func TestGraphWithoutNotes(t *testing.T) {
	dir := t.TempDir()
	if notes := all(t, dir); len(notes) != 0 {
		t.Errorf("notes = %v", notes)
	}
	if err := apply(PlanGuideRename(dir, "a", "b")); err != nil {
		t.Error(err)
	}
	if entries, err := os.ReadDir(dir); err != nil || len(entries) != 0 {
		t.Errorf("created %v, %v", entries, err)
	}
}

func TestSaveAndDelete(t *testing.T) {
	dir := t.TempDir()
	text := "Why does `#include <stdio.h>` need $x^2$?\n\n- é"
	passages := []Passage{{Start: 4, End: 8, Quote: "one\ntwo"}, {Start: 12, End: 12, Quote: "three"}}
	first := save(t, dir, Note{GuideID: "a", Passages: passages, Text: text})
	second := save(t, dir, Note{GuideID: "a", Text: "about the whole guide"})
	if first.ID == "" || first.ID == second.ID || first.CreatedAt == "" || first.UpdatedAt != first.CreatedAt {
		t.Errorf("notes = %+v and %+v", first, second)
	}
	if got := all(t, dir); !reflect.DeepEqual(got, map[string]Note{first.ID: first, second.ID: second}) {
		t.Errorf("notes = %+v", got)
	}

	edit := first
	edit.Text, edit.CreatedAt = "clearer", "ignored"
	edited := save(t, dir, edit)
	if edited.Text != "clearer" || edited.CreatedAt != first.CreatedAt || edited.UpdatedAt <= first.UpdatedAt {
		t.Errorf("edited = %+v, first = %+v", edited, first)
	}

	// first is outdated now.
	if _, err := Save(dir, first); !errors.Is(err, revision.ErrChanged) {
		t.Errorf("saving an old version: %v", err)
	}
	if err := Delete(dir, first.ID, first.UpdatedAt); !errors.Is(err, revision.ErrChanged) {
		t.Errorf("deleting an old version: %v", err)
	}
	if got := all(t, dir)[first.ID]; !reflect.DeepEqual(got, edited) {
		t.Errorf("note = %+v, want %+v", got, edited)
	}

	if err := Delete(dir, edited.ID, edited.UpdatedAt); err != nil {
		t.Fatal(err)
	}
	if got := all(t, dir); !reflect.DeepEqual(got, map[string]Note{second.ID: second}) {
		t.Errorf("notes = %+v", got)
	}
	if err := Delete(dir, edited.ID, edited.UpdatedAt); !errors.Is(err, ErrNotFound) {
		t.Errorf("deleting twice: %v", err)
	}
	if _, err := Save(dir, edited); !errors.Is(err, ErrNotFound) {
		t.Errorf("saving a deleted note: %v", err)
	}
}

func TestEachVersionHasItsOwnTime(t *testing.T) {
	dir := t.TempDir()
	future := `{"notes": {"n": {"id": "n", "guide_id": "a", "text": "x", "created_at": "2999-01-01T00:00:00.000Z", "updated_at": "2999-01-01T00:00:00.000Z"}}}`
	if err := os.WriteFile(filepath.Join(dir, FileName), []byte(future), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := save(t, dir, all(t, dir)["n"]).UpdatedAt; got != "2999-01-01T00:00:00.001Z" {
		t.Errorf("updated at %s", got)
	}
}

func TestInvalidNotesAreRefused(t *testing.T) {
	dir := t.TempDir()
	for _, note := range []Note{
		{Text: "x"},
		{GuideID: "a", Text: " \n"},
		{GuideID: "a", Text: "x", Passages: []Passage{{Start: 0, End: 2, Quote: "q"}}},
		{GuideID: "a", Text: "x", Passages: []Passage{{Start: 3, End: 2, Quote: "q"}}},
		{GuideID: "a", Text: "x", Passages: []Passage{{Start: 1, End: 2}}},
	} {
		if _, err := Save(dir, note); !errors.Is(err, ErrInvalid) {
			t.Errorf("%+v: %v", note, err)
		}
	}
	if len(all(t, dir)) != 0 {
		t.Error("saved an invalid note")
	}
}

func TestBrokenFileIsLeftAlone(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, FileName)
	if err := os.WriteFile(path, []byte(`{"notes": {`), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := Save(dir, Note{GuideID: "a", Text: "x"}); err == nil || !strings.Contains(err.Error(), FileName) {
		t.Errorf("err = %v", err)
	}
	if data, err := os.ReadFile(path); err != nil || string(data) != `{"notes": {` {
		t.Errorf("file = %q, %v", data, err)
	}
}

func TestRenameGuideRefs(t *testing.T) {
	dir := t.TempDir()
	moved := save(t, dir, Note{GuideID: "a", Passages: []Passage{{Start: 1, End: 1, Quote: "q"}}, Text: "x"})
	other := save(t, dir, Note{GuideID: "ab", Text: "y"})
	if err := apply(PlanGuideRename(dir, "a", "b")); err != nil {
		t.Fatal(err)
	}
	if _, err := Save(dir, moved); !errors.Is(err, revision.ErrChanged) {
		t.Errorf("saving under the old name: %v", err)
	}
	got := all(t, dir)
	moved.GuideID, moved.UpdatedAt = "b", got[moved.ID].UpdatedAt
	if !reflect.DeepEqual(got, map[string]Note{moved.ID: moved, other.ID: other}) {
		t.Errorf("notes = %+v", got)
	}
	if got, err := CountByGuide(dir); err != nil || !reflect.DeepEqual(got, map[string]int{"b": 1, "ab": 1}) {
		t.Errorf("counts = %v, %v", got, err)
	}
}

func TestSavingAtOnceLosesNothing(t *testing.T) {
	dir := t.TempDir()
	var group sync.WaitGroup
	for range 20 {
		group.Go(func() {
			if _, err := Save(dir, Note{GuideID: "a", Text: "x"}); err != nil {
				t.Error(err)
			}
		})
	}
	group.Wait()
	if got := len(all(t, dir)); got != 20 {
		t.Errorf("kept %d notes", got)
	}
}

// apply writes the files of a plan.
func apply(files map[string][]byte, err error) error {
	if err != nil {
		return err
	}
	return atomicfile.WriteAll(files)
}
