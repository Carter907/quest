package curriculum

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/practice"
)

func TestCreateAndSaveCurriculum(t *testing.T) {
	dir := t.TempDir()

	created, err := Create(dir, CreateCurriculumRequest{
		FolderPath: "systems/core",
		Curriculum: CurriculumInputDTO{
			ID:            "os-track",
			Title:         "Operating Systems",
			Subtitle:      "Kernel to userspace",
			Timeline:      "4 weeks",
			Tags:          []string{"systems", "kernel"},
			TargetOutcome: "Build a toy scheduler",
			Resources: CurriculumResourcesDTO{
				PrimarySpine: []ResourceLinkDTO{
					{Title: "OSTEP", URL: "https://pages.cs.wisc.edu/~remzi/OSTEP/", Note: "Primary text"},
				},
				Triage: []ResourceTriageDTO{
					{
						Source: "OSTEP",
						Path:   "books/ostep",
						Rows:   []TriageRowDTO{{Priority: "use", Section: "Ch 4-9", Note: "Processes"}},
					},
				},
			},
			Units: []UnitInputDTO{
				{
					ID:         "unit-1",
					Title:      "Processes",
					Goal:       "Understand context switching",
					TimeBudget: "1 week",
					Topics:     []string{"fork", "exec"},
					Guides: []GuideRefInputDTO{
						{ID: "process-model"},
						{ID: "virtual-mem", Title: "Virtual Memory", SuggestedPath: "systems/vm.md", Optional: true},
					},
					Quizzes: []QuizRefInputDTO{
						{ID: "os-quiz-1", MasteryThreshold: 0.8},
						{ID: "os-quiz-2", MasteryThreshold: 0.9, Optional: true},
					},
					Readings: []ReadingInputDTO{
						{ID: "r1", Title: "OSTEP Ch 4", URL: "https://example.com/ch4", Source: "OSTEP"},
					},
					Projects: []ProjectInputDTO{
						{ID: "p1", Title: "Mini Shell", Summary: "Build a shell", Path: "labs/shell", Commands: map[string]string{"test": "go test ./..."}},
					},
					Materials: []MaterialInputDTO{
						{Title: "Cheatsheet", Path: ".materials/os.pdf"},
					},
					DoneCriteria: []CriterionInputDTO{
						{ID: "c1", Text: "Explain fork vs exec"},
					},
				},
			},
			SignoffChecklist: []CriterionInputDTO{
				{ID: "s1", Text: "Pass capstone review"},
			},
		},
	})
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}
	if created.ID != "os-track" || created.FolderPath != "systems/core" || len(created.Units) != 1 {
		t.Fatalf("unexpected created curriculum: %+v", created)
	}

	// Verify canonical YAML uses scalar shorthand for simple guide/quiz refs.
	rawBytes, err := os.ReadFile(created.FilePath)
	if err != nil {
		t.Fatalf("read created yaml failed: %v", err)
	}
	rawText := string(rawBytes)
	if !strings.Contains(rawText, "- process-model\n") {
		t.Fatalf("expected scalar shorthand for simple guide ref, got:\n%s", rawText)
	}
	if !strings.Contains(rawText, "- os-quiz-1\n") {
		t.Fatalf("expected scalar shorthand for default-threshold quiz ref, got:\n%s", rawText)
	}

	// Duplicate ID should fail (case-insensitive).
	if _, err := Create(dir, CreateCurriculumRequest{
		Curriculum: CurriculumInputDTO{ID: "OS-TRACK", Title: "Dup"},
	}); err == nil {
		t.Fatalf("expected duplicate ID error")
	}

	// Invalid IDs / folder traversal should fail.
	for _, badID := range []string{"", "a/b", "a::b", ".hidden"} {
		if _, err := Create(dir, CreateCurriculumRequest{
			Curriculum: CurriculumInputDTO{ID: badID, Title: "Bad"},
		}); err == nil {
			t.Fatalf("expected error for bad id %q", badID)
		}
	}
	if _, err := Create(dir, CreateCurriculumRequest{
		FolderPath: "../escape",
		Curriculum: CurriculumInputDTO{ID: "safe", Title: "Safe"},
	}); err == nil {
		t.Fatalf("expected path traversal error")
	}

	// Save updated title and added unit.
	saved, err := Save(dir, "os-track", CurriculumInputDTO{
		Title: "Operating Systems v2",
		Units: []UnitInputDTO{
			{ID: "unit-1", Title: "Processes Updated"},
			{ID: "unit-2", Title: "Concurrency"},
		},
	})
	if err != nil {
		t.Fatalf("Save failed: %v", err)
	}
	if saved.Title != "Operating Systems v2" || len(saved.Units) != 2 {
		t.Fatalf("unexpected saved curriculum: %+v", saved)
	}
}

func TestRenameMoveDuplicateDeleteCurriculum(t *testing.T) {
	dir := t.TempDir()

	created, err := Create(dir, CreateCurriculumRequest{
		FolderPath: "tracks",
		Curriculum: CurriculumInputDTO{
			ID:    "ml-basics",
			Title: "ML Basics",
			Units: []UnitInputDTO{
				{
					ID:           "u1",
					Title:        "Linear Algebra",
					DoneCriteria: []CriterionInputDTO{{ID: "c1", Text: "Dot product"}},
				},
			},
		},
	})
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	// Mark a checkmark in .practice_history.json.
	checkKey := practice.CurriculumUnitItemKey("ml-basics", "u1", "criterion", "c1")
	if _, err := practice.SetCurriculumCheck(dir, checkKey, true); err != nil {
		t.Fatalf("SetCurriculumCheck failed: %v", err)
	}

	// Rename ml-basics -> ml-foundations.
	renRes, err := Rename(dir, "ml-basics", "ml-foundations")
	if err != nil {
		t.Fatalf("Rename failed: %v", err)
	}
	if renRes.NewID != "ml-foundations" || renRes.MigratedChecks != 1 {
		t.Fatalf("unexpected rename result: %+v", renRes)
	}
	if _, err := os.Stat(created.FilePath); !os.IsNotExist(err) {
		t.Fatalf("expected old file removed")
	}
	detail, err := Get(dir, "ml-foundations")
	if err != nil {
		t.Fatalf("expected Get(ml-foundations) to succeed, got err=%v", err)
	}
	progMap, err := practice.GetCurriculumProgress(dir)
	if err != nil || !progMap[detail.Units[0].DoneCriteria[0].CheckKey].Completed {
		t.Fatalf("expected migrated progress preserved after rename, got progMap=%+v err=%v", progMap, err)
	}

	// Move to root folder "".
	moved, err := Move(dir, "ml-foundations", "")
	if err != nil {
		t.Fatalf("Move failed: %v", err)
	}
	if moved.FolderPath != "" || filepath.Dir(moved.FilePath) != curriculumsDir(dir) {
		t.Fatalf("unexpected moved location: %+v", moved)
	}

	// Duplicate to nested folder "archive" with fresh 0% progress.
	dup, err := Duplicate(dir, "ml-foundations", "ml-foundations-v2", "ML Foundations Copy", "archive")
	if err != nil {
		t.Fatalf("Duplicate failed: %v", err)
	}
	if dup.ID != "ml-foundations-v2" || dup.FolderPath != "archive" || dup.Progress.Completed != 0 {
		t.Fatalf("unexpected duplicate: %+v", dup)
	}

	// Delete ml-foundations and verify checkmarks cleared.
	delRes, err := Delete(dir, "ml-foundations")
	if err != nil {
		t.Fatalf("Delete failed: %v", err)
	}
	if delRes.ClearedChecks != 1 {
		t.Fatalf("expected 1 cleared check, got %+v", delRes)
	}
	if _, err := Get(dir, "ml-foundations"); err == nil {
		t.Fatalf("expected deleted curriculum to not be found")
	}
	checks, err := practice.GetCurriculumProgress(dir)
	if err != nil {
		t.Fatal(err)
	}
	for key := range checks {
		if strings.HasPrefix(key, "ml-foundations::") {
			t.Errorf("check %q is left after delete", key)
		}
	}
}

func TestRenameCurriculumKeepsTheRestOfTheFile(t *testing.T) {
	// Writing the description again adds a blank line to it.
	const rest = "title:   Old\n\ndescription: >\n  one\n    two\n  three\nunits:\n    - id: u1   # c\n      title: \"One\"\n"
	tests := []struct{ name, before, after string }{
		{"id", "# Mine\nid:   \"old\"   # c\n" + rest, "# Mine\nid:   \"new\"   # c\n" + rest},
		{"no id", "# Mine\n" + rest, "# Mine\nid: new\n" + rest},
	}
	for _, tt := range tests {
		for _, newline := range []string{"\n", "\r\n"} {
			t.Run(tt.name, func(t *testing.T) {
				dir := t.TempDir()
				path := filepath.Join(curriculumsDir(dir), "old.yaml")
				if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(path, []byte(strings.ReplaceAll(tt.before, "\n", newline)), 0o644); err != nil {
					t.Fatal(err)
				}
				if _, err := Rename(dir, "old", "new"); err != nil {
					t.Fatal(err)
				}
				got, err := os.ReadFile(filepath.Join(curriculumsDir(dir), "new.yaml"))
				if err != nil {
					t.Fatal(err)
				}
				if want := strings.ReplaceAll(tt.after, "\n", newline); string(got) != want {
					t.Errorf("got:\n%s\nwant:\n%s", got, want)
				}
			})
		}
	}
}
