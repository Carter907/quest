package practice

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
)

func TestPracticeHistoryEmptyWorkspace(t *testing.T) {
	dir := t.TempDir()

	hist, err := GetHistory(dir)
	if err != nil || len(hist) != 0 {
		t.Fatalf("expected empty history, got %+v err=%v", hist, err)
	}

	qHist, err := GetQuizHistory(dir)
	if err != nil || len(qHist) != 0 {
		t.Fatalf("expected empty quiz history, got %+v err=%v", qHist, err)
	}

	curr, err := GetCurriculumProgress(dir)
	if err != nil || len(curr) != 0 {
		t.Fatalf("expected empty curriculum progress, got %+v err=%v", curr, err)
	}

	count, err := CountRecordsForGuide(dir, "guide-a")
	if err != nil || count != 0 {
		t.Fatalf("expected 0 records, got %d err=%v", count, err)
	}

	// Rename/Delete on missing history file should be no-ops and not create a file.
	if files, err := PlanGuideRename(dir, "old", "new"); err != nil || len(files) != 0 {
		t.Fatalf("expected no rename, got %d files err=%v", len(files), err)
	}
	if files, err := PlanGuideRemoval(dir, "old"); err != nil || len(files) != 0 {
		t.Fatalf("expected no removal, got %d files err=%v", len(files), err)
	}
	if _, err := os.Stat(filepath.Join(dir, ".practice_history.json")); !os.IsNotExist(err) {
		t.Fatalf("expected no history file created on read/no-op operations")
	}
}

func TestRecordAttemptAndQuizAttempt(t *testing.T) {
	dir := t.TempDir()

	if err := RecordAttempt(dir, "item-1", "guide-a", true); err != nil {
		t.Fatalf("RecordAttempt 1 failed: %v", err)
	}
	if err := RecordAttempt(dir, "item-1", "guide-a", false); err != nil {
		t.Fatalf("RecordAttempt 2 failed: %v", err)
	}
	if err := RecordAttempt(dir, "item-2", "guide-b", true); err != nil {
		t.Fatalf("RecordAttempt 3 failed: %v", err)
	}

	hist, err := GetHistory(dir)
	if err != nil {
		t.Fatal(err)
	}
	rec := hist["item-1"]
	if rec.Attempts != 2 || rec.Correct != 1 || rec.LastCorrect || rec.GuideID != "guide-a" || rec.LastPracticedAt == "" {
		t.Fatalf("unexpected practice record: %+v", rec)
	}

	// Standalone quiz attempts share the same file without clobbering guide records.
	if err := RecordQuizAttempt(dir, "midterm", "q-1", false); err != nil {
		t.Fatalf("RecordQuizAttempt 1 failed: %v", err)
	}
	if err := RecordQuizAttempt(dir, "midterm", "q-1", true); err != nil {
		t.Fatalf("RecordQuizAttempt 2 failed: %v", err)
	}

	qHist, err := GetQuizHistory(dir)
	if err != nil {
		t.Fatal(err)
	}
	qRec := qHist[QuizRecordKey("midterm", "q-1")]
	if qRec.Key != QuizRecordKey("midterm", "q-1") || qRec.Attempts != 2 || qRec.Correct != 1 || !qRec.LastCorrect {
		t.Fatalf("unexpected quiz record: %+v", qRec)
	}

	// Verify guide records remained intact.
	hist, err = GetHistory(dir)
	if err != nil || len(hist) != 2 {
		t.Fatalf("expected 2 guide records intact, got %+v err=%v", hist, err)
	}
}

func TestCurriculumCheckAndGuideCascades(t *testing.T) {
	dir := t.TempDir()

	if err := RecordAttempt(dir, "item-1", "atoms", true); err != nil {
		t.Fatalf("RecordAttempt failed: %v", err)
	}
	if err := RecordAttempt(dir, "item-2", "atoms", false); err != nil {
		t.Fatalf("RecordAttempt failed: %v", err)
	}
	if err := RecordAttempt(dir, "item-3", "bonds", true); err != nil {
		t.Fatalf("RecordAttempt failed: %v", err)
	}

	guideKey := CurriculumUnitItemKey("chem-101", "unit-1", "guide", "atoms")
	signoffKey := CurriculumSignoffKey("chem-101", "final-exam")

	progress, err := SetCurriculumCheck(dir, guideKey, true)
	if err != nil || !progress[guideKey].Completed || progress[guideKey].UpdatedAt == "" {
		t.Fatalf("SetCurriculumCheck(guideKey) failed: %+v err=%v", progress, err)
	}
	progress, err = SetCurriculumCheck(dir, signoffKey, true)
	if err != nil || !progress[signoffKey].Completed {
		t.Fatalf("SetCurriculumCheck(signoffKey) failed: %+v err=%v", progress, err)
	}

	count, err := CountRecordsForGuide(dir, "atoms")
	if err != nil || count != 2 {
		t.Fatalf("expected 2 records for atoms, got %d err=%v", count, err)
	}

	// Rename guide "atoms" -> "atomic_structure" should update both Records and CurriculumProgress keys.
	if err := apply(PlanGuideRename(dir, "atoms", "atomic_structure")); err != nil {
		t.Fatal(err)
	}

	renamed, err := GetHistory(dir)
	if err != nil {
		t.Fatal(err)
	}
	rec1 := renamed["item-1"]
	if rec1.GuideID != "atomic_structure" {
		t.Fatalf("expected item-1 guide_id to be updated, got %+v", rec1)
	}
	if rec2 := renamed["item-2"]; rec2.GuideID != "atomic_structure" {
		t.Fatalf("expected item-2 guide_id to be updated, got %+v", rec2)
	}
	rec3 := renamed["item-3"]
	if rec3.GuideID != "bonds" {
		t.Fatalf("expected item-3 guide_id untouched, got %+v", rec3)
	}

	newGuideKey := CurriculumUnitItemKey("chem-101", "unit-1", "guide", "atomic_structure")
	curr, err := GetCurriculumProgress(dir)
	if err != nil {
		t.Fatalf("GetCurriculumProgress failed: %v", err)
	}
	if _, stillOld := curr[guideKey]; stillOld {
		t.Fatalf("expected old curriculum guide key %q to be removed", guideKey)
	}
	if !curr[newGuideKey].Completed || !curr[signoffKey].Completed {
		t.Fatalf("expected remapped guide key and signoff key completed, got %+v", curr)
	}

	// Delete records for "atomic_structure" should remove 2 and leave "bonds".
	if err := apply(PlanGuideRemoval(dir, "atomic_structure")); err != nil {
		t.Fatal(err)
	}
	remaining, err := GetHistory(dir)
	if err != nil || len(remaining) != 1 || remaining["item-3"].GuideID != "bonds" {
		t.Fatalf("unexpected remaining records: %+v err=%v", remaining, err)
	}
}

func TestCorruptedHistoryFileReturnsError(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, ".practice_history.json"), []byte("{not-json"), 0644); err != nil {
		t.Fatalf("write corrupt file: %v", err)
	}
	if _, err := GetHistory(dir); err == nil {
		t.Fatalf("expected error on corrupted history JSON")
	}
}

func TestCurriculumLifecyclePracticeCascades(t *testing.T) {
	dir := t.TempDir()

	// Seed guide & quiz records alongside two curriculums with a shared prefix ("ml" vs "ml-ops").
	if err := RecordAttempt(dir, "item-1", "linear-algebra", true); err != nil {
		t.Fatalf("RecordAttempt failed: %v", err)
	}
	if err := RecordQuizAttempt(dir, "quiz-1", "q-1", true); err != nil {
		t.Fatalf("RecordQuizAttempt failed: %v", err)
	}

	mlRead := CurriculumUnitItemKey("ml", "u1", "reading", "r1")
	mlSign := CurriculumSignoffKey("ml", "s1")
	mlFalse := CurriculumUnitItemKey("ml", "u1", "criterion", "c1")
	mlOpsRead := CurriculumUnitItemKey("ml-ops", "u1", "reading", "r1")

	if _, err := SetCurriculumCheck(dir, mlRead, true); err != nil {
		t.Fatalf("SetCurriculumCheck failed: %v", err)
	}
	if _, err := SetCurriculumCheck(dir, mlSign, true); err != nil {
		t.Fatalf("SetCurriculumCheck failed: %v", err)
	}
	if _, err := SetCurriculumCheck(dir, mlFalse, false); err != nil {
		t.Fatalf("SetCurriculumCheck failed: %v", err)
	}
	if _, err := SetCurriculumCheck(dir, mlOpsRead, true); err != nil {
		t.Fatalf("SetCurriculumCheck failed: %v", err)
	}

	// Rename "ml" -> "machine-learning" should migrate all 3 entries for "ml" and leave "ml-ops" intact.
	migrated, err := RenameCurriculumRefs(dir, "ml", "machine-learning")
	if err != nil || migrated != 3 {
		t.Fatalf("expected 3 migrated checks, got %d err=%v", migrated, err)
	}
	curr, err := GetCurriculumProgress(dir)
	if err != nil {
		t.Fatalf("GetCurriculumProgress failed: %v", err)
	}
	if _, ok := curr[mlRead]; ok {
		t.Fatalf("old key %q should be gone", mlRead)
	}
	if !curr[CurriculumUnitItemKey("machine-learning", "u1", "reading", "r1")].Completed {
		t.Fatalf("expected migrated reading key completed")
	}
	if !curr[CurriculumSignoffKey("machine-learning", "s1")].Completed {
		t.Fatalf("expected migrated signoff key completed")
	}
	if !curr[mlOpsRead].Completed {
		t.Fatalf("expected ml-ops key untouched")
	}

	// Delete checks for "machine-learning" should clear its 3 entries, preserve ml-ops, and preserve guide/quiz history.
	removed, err := DeleteCurriculumChecks(dir, "machine-learning")
	if err != nil || removed != 3 {
		t.Fatalf("expected 3 removed checks, got %d err=%v", removed, err)
	}
	curr, _ = GetCurriculumProgress(dir)
	if len(curr) != 1 || !curr[mlOpsRead].Completed {
		t.Fatalf("expected only ml-ops remaining, got %+v", curr)
	}
	hist, _ := GetHistory(dir)
	qHist, _ := GetQuizHistory(dir)
	if len(hist) != 1 || len(qHist) != 1 {
		t.Fatalf("expected guide and quiz practice records preserved, got hist=%d qHist=%d", len(hist), len(qHist))
	}
}

func TestLastPracticed(t *testing.T) {
	for name, tt := range map[string]struct{ history, want string }{
		"nothing":    {`{}`, ""},
		"question":   {`{"records": {"a": {"last_practiced_at": "2026-03-01T00:00:00Z"}, "b": {"last_practiced_at": "2026-02-01T00:00:00Z"}}}`, "2026-03-01T00:00:00Z"},
		"quiz":       {`{"records": {"a": {"last_practiced_at": "2026-03-01T00:00:00Z"}}, "quiz_records": {"q::a": {"last_practiced_at": "2026-04-01T00:00:00Z"}}}`, "2026-04-01T00:00:00Z"},
		"curriculum": {`{"curriculum_progress": {"c::signoff::a": {"updated_at": "2026-05-01T00:00:00Z"}}}`, "2026-05-01T00:00:00Z"},
		"time zones": {`{"records": {"a": {"last_practiced_at": "2026-03-01T01:00:00+05:00"}, "b": {"last_practiced_at": "2026-02-28T23:00:00Z"}}}`, "2026-02-28T23:00:00Z"},
		"bad date":   {`{"records": {"a": {"last_practiced_at": "yesterday"}}}`, ""},
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			if err := os.WriteFile(getPracticeHistoryPath(dir), []byte(tt.history), 0o644); err != nil {
				t.Fatal(err)
			}
			got, err := LastPracticed(dir)
			if err != nil {
				t.Fatal(err)
			}
			if tt.want == "" {
				if !got.IsZero() {
					t.Errorf("got %v", got)
				}
			} else if want, _ := time.Parse(time.RFC3339, tt.want); !got.Equal(want) {
				t.Errorf("got %v, want %v", got, want)
			}
		})
	}
	if got, err := LastPracticed(t.TempDir()); err != nil || !got.IsZero() {
		t.Errorf("without progress: %v, %v", got, err)
	}
}

// apply writes the files of a plan.
func apply(files map[string][]byte, err error) error {
	if err != nil {
		return err
	}
	return atomicfile.WriteAll(files)
}
