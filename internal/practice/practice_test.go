package practice

import (
	"os"
	"path/filepath"
	"testing"
)

func TestPracticeHistoryEmptyWorkspace(t *testing.T) {
	dir := t.TempDir()

	hist, err := GetHistory(dir)
	if err != nil || len(hist) != 0 {
		t.Fatalf("expected empty history, got %+v err=%v", hist, err)
	}

	rec, err := GetRecord(dir, "q-1")
	if err != nil || rec != nil {
		t.Fatalf("expected nil record, got %+v err=%v", rec, err)
	}

	qHist, err := GetQuizHistory(dir)
	if err != nil || len(qHist) != 0 {
		t.Fatalf("expected empty quiz history, got %+v err=%v", qHist, err)
	}

	qRec, err := GetQuizRecord(dir, "quiz-1", "q-1")
	if err != nil || qRec != nil {
		t.Fatalf("expected nil quiz record, got %+v err=%v", qRec, err)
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
	if n, err := RenameGuideRefs(dir, "old", "new"); err != nil || n != 0 {
		t.Fatalf("expected 0 renamed, got %d err=%v", n, err)
	}
	if n, err := DeleteRecordsForGuide(dir, "old"); err != nil || n != 0 {
		t.Fatalf("expected 0 deleted, got %d err=%v", n, err)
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

	rec, err := GetRecord(dir, "item-1")
	if err != nil || rec == nil {
		t.Fatalf("GetRecord failed: %+v err=%v", rec, err)
	}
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

	qRec, err := GetQuizRecord(dir, "midterm", "q-1")
	if err != nil || qRec == nil {
		t.Fatalf("GetQuizRecord failed: %+v err=%v", qRec, err)
	}
	if qRec.Key != QuizRecordKey("midterm", "q-1") || qRec.Attempts != 2 || qRec.Correct != 1 || !qRec.LastCorrect {
		t.Fatalf("unexpected quiz record: %+v", qRec)
	}

	// Verify guide records remained intact.
	hist, err := GetHistory(dir)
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
	updated, err := RenameGuideRefs(dir, "atoms", "atomic_structure")
	if err != nil || updated != 2 {
		t.Fatalf("expected 2 renamed records, got %d err=%v", updated, err)
	}

	rec1, _ := GetRecord(dir, "item-1")
	if rec1 == nil || rec1.GuideID != "atomic_structure" {
		t.Fatalf("expected item-1 guide_id to be updated, got %+v", rec1)
	}
	rec3, _ := GetRecord(dir, "item-3")
	if rec3 == nil || rec3.GuideID != "bonds" {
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
	removed, err := DeleteRecordsForGuide(dir, "atomic_structure")
	if err != nil || removed != 2 {
		t.Fatalf("expected 2 removed, got %d err=%v", removed, err)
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
