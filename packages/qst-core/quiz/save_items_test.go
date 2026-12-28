package quiz

import (
	"errors"
	"os"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/revision"
)

func TestSaveItemsSavesAllOrNone(t *testing.T) {
	dir := t.TempDir()
	item := func(id string, prompt string) QuizItemDTO {
		return QuizItemDTO{ID: id, GuideID: "Limit", Type: "essay", Prompt: prompt, Solution: "s"}
	}
	if err := SaveItems(dir, []ItemEdit{{Item: item("q1", "One")}, {Item: item("q2", "Two")}}); err != nil {
		t.Fatal(err)
	}
	items, err := GetItems(dir, "")
	if err != nil || len(items) != 2 {
		t.Fatalf("items = %+v, %v", items, err)
	}
	base, err := ItemRevision(items[0])
	if err != nil {
		t.Fatal(err)
	}
	before, err := os.ReadFile(getItemsFilePath(dir))
	if err != nil {
		t.Fatal(err)
	}

	good := ItemEdit{Item: item("q1", "Edited"), BaseRevision: base}
	for name, bad := range map[string]ItemEdit{
		"ID in use":      {Item: item("q2", "Again")},
		"same ID twice":  {Item: item("q1", "Again")},
		"empty prompt":   {Item: item("q3", "")},
		"outdated":       {Item: item("q2", "Edited"), BaseRevision: base},
		"deleted before": {Item: item("gone", "Edited"), BaseRevision: base},
	} {
		if err := SaveItems(dir, []ItemEdit{good, bad}); err == nil {
			t.Errorf("%s: saved", name)
		} else if bad.BaseRevision != "" && !errors.Is(err, revision.ErrChanged) {
			t.Errorf("%s: error = %v", name, err)
		}
		if after, err := os.ReadFile(getItemsFilePath(dir)); err != nil || string(after) != string(before) {
			t.Errorf("%s: the file changed", name)
		}
	}

	// An unknown creation date stays unknown.
	if err := os.WriteFile(getItemsFilePath(dir), []byte("items:\n  - {id: old, guide_id: Limit, type: essay, prompt: Old, solution: s}\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := SaveItem(dir, item("old", "Edited")); err != nil {
		t.Fatal(err)
	}
	if old, err := GetItems(dir, ""); err != nil || len(old) != 1 || old[0].CreatedAt != "" {
		t.Errorf("items = %+v, %v", old, err)
	}
	if err := os.WriteFile(getItemsFilePath(dir), before, 0o644); err != nil {
		t.Fatal(err)
	}

	if err := SaveItems(dir, []ItemEdit{good, {Item: item("q3", "Three")}}); err != nil {
		t.Fatal(err)
	}
	after, err := GetItems(dir, "")
	if err != nil || len(after) != 3 || after[0].Prompt != "Edited" || after[0].CreatedAt != items[0].CreatedAt {
		t.Errorf("items = %+v, %v", after, err)
	}
}
