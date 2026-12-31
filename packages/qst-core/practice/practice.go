package practice

import (
	"encoding/json"
	"maps"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/graphlock"
)

type PracticeRecordDTO struct {
	ItemID          string `json:"item_id"`
	GuideID         string `json:"guide_id"`
	Attempts        int    `json:"attempts"`
	Correct         int    `json:"correct"`
	LastCorrect     bool   `json:"last_correct"`
	LastPracticedAt string `json:"last_practiced_at"`
}

type QuizPracticeRecordDTO struct {
	Key             string `json:"key"`
	QuizID          string `json:"quiz_id"`
	ItemID          string `json:"item_id"`
	Attempts        int    `json:"attempts"`
	Correct         int    `json:"correct"`
	LastCorrect     bool   `json:"last_correct"`
	LastPracticedAt string `json:"last_practiced_at"`
}

type CurriculumCheckDTO struct {
	Completed bool   `json:"completed"`
	UpdatedAt string `json:"updated_at"`
}

type PracticeHistoryStore struct {
	Records            map[string]PracticeRecordDTO     `json:"records"`
	QuizRecords        map[string]QuizPracticeRecordDTO `json:"quiz_records,omitempty"`
	CurriculumProgress map[string]CurriculumCheckDTO    `json:"curriculum_progress,omitempty"`
}

func getPracticeHistoryPath(dirPath string) string {
	return filepath.Join(dirPath, ".practice_history.json")
}

func loadHistory(dirPath string) (*PracticeHistoryStore, error) {
	data, err := os.ReadFile(getPracticeHistoryPath(dirPath))
	if os.IsNotExist(err) {
		return &PracticeHistoryStore{
			Records:            make(map[string]PracticeRecordDTO),
			QuizRecords:        make(map[string]QuizPracticeRecordDTO),
			CurriculumProgress: make(map[string]CurriculumCheckDTO),
		}, nil
	} else if err != nil {
		return nil, err
	}

	var store PracticeHistoryStore
	if err := json.Unmarshal(data, &store); err != nil {
		return nil, err
	}
	if store.Records == nil {
		store.Records = make(map[string]PracticeRecordDTO)
	}
	if store.QuizRecords == nil {
		store.QuizRecords = make(map[string]QuizPracticeRecordDTO)
	}
	if store.CurriculumProgress == nil {
		store.CurriculumProgress = make(map[string]CurriculumCheckDTO)
	}
	return &store, nil
}

// GetHistory returns all saved question practice records.
func GetHistory(dirPath string) (map[string]PracticeRecordDTO, error) {
	store, err := loadHistory(dirPath)
	if err != nil {
		return nil, err
	}
	return store.Records, nil
}

// RecordAttempt updates practice attempts and accuracy for a question.
func RecordAttempt(dirPath string, itemID string, guideID string, correct bool) error {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return err
	}
	defer unlock()

	store, err := loadHistory(dirPath)
	if err != nil {
		return err
	}

	rec, exists := store.Records[itemID]
	if !exists {
		rec = PracticeRecordDTO{
			ItemID:  itemID,
			GuideID: guideID,
		}
	}

	rec.Attempts++
	if correct {
		rec.Correct++
	}
	rec.LastCorrect = correct
	rec.LastPracticedAt = time.Now().UTC().Format(time.RFC3339)
	store.Records[itemID] = rec

	data, err := json.MarshalIndent(store, "", "  ")
	if err != nil {
		return err
	}
	return atomicfile.Write(getPracticeHistoryPath(dirPath), data)
}

// QuizRecordKey builds the canonical key used to store standalone quiz practice records.
func QuizRecordKey(quizID string, itemID string) string {
	return quizID + "::" + itemID
}

// GetQuizHistory returns all saved standalone quiz practice records.
func GetQuizHistory(dirPath string) (map[string]QuizPracticeRecordDTO, error) {
	store, err := loadHistory(dirPath)
	if err != nil {
		return nil, err
	}
	return store.QuizRecords, nil
}

// RecordQuizAttempt updates practice attempts and accuracy for a standalone quiz question.
func RecordQuizAttempt(dirPath string, quizID string, itemID string, correct bool) error {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return err
	}
	defer unlock()

	store, err := loadHistory(dirPath)
	if err != nil {
		return err
	}

	key := QuizRecordKey(quizID, itemID)
	rec, exists := store.QuizRecords[key]
	if !exists {
		rec = QuizPracticeRecordDTO{
			Key:    key,
			QuizID: quizID,
			ItemID: itemID,
		}
	}

	rec.Attempts++
	if correct {
		rec.Correct++
	}
	rec.LastCorrect = correct
	rec.LastPracticedAt = time.Now().UTC().Format(time.RFC3339)
	store.QuizRecords[key] = rec

	data, err := json.MarshalIndent(store, "", "  ")
	if err != nil {
		return err
	}
	return atomicfile.Write(getPracticeHistoryPath(dirPath), data)
}

// CurriculumUnitItemKey builds the canonical persistence key for a unit curriculum item.
func CurriculumUnitItemKey(curriculumID, unitID, kind, itemID string) string {
	return curriculumID + "::" + unitID + "::" + kind + "::" + itemID
}

// CurriculumSignoffKey builds the canonical persistence key for a track signoff item.
func CurriculumSignoffKey(curriculumID, itemID string) string {
	return curriculumID + "::signoff::" + itemID
}

// GetCurriculumProgress returns all saved manual curriculum completion records.
func GetCurriculumProgress(dirPath string) (map[string]CurriculumCheckDTO, error) {
	store, err := loadHistory(dirPath)
	if err != nil {
		return nil, err
	}
	return store.CurriculumProgress, nil
}

// SetCurriculumCheck updates a curriculum checkoff entry in .practice_history.json and returns the full map.
func SetCurriculumCheck(dirPath string, key string, completed bool) (map[string]CurriculumCheckDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	store, err := loadHistory(dirPath)
	if err != nil {
		return nil, err
	}

	store.CurriculumProgress[key] = CurriculumCheckDTO{
		Completed: completed,
		UpdatedAt: time.Now().UTC().Format(time.RFC3339),
	}

	data, err := json.MarshalIndent(store, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := atomicfile.Write(getPracticeHistoryPath(dirPath), data); err != nil {
		return nil, err
	}
	return store.CurriculumProgress, nil
}

// LastPracticed returns when a question was last answered or a curriculum item last changed. It is the zero time if the
// graph has no progress.
func LastPracticed(dirPath string) (time.Time, error) {
	store, err := loadHistory(dirPath)
	if err != nil {
		return time.Time{}, err
	}
	var last time.Time
	note := func(saved string) {
		if at, err := time.Parse(time.RFC3339, saved); err == nil && at.After(last) {
			last = at
		}
	}
	for _, rec := range store.Records {
		note(rec.LastPracticedAt)
	}
	for _, rec := range store.QuizRecords {
		note(rec.LastPracticedAt)
	}
	for _, check := range store.CurriculumProgress {
		note(check.UpdatedAt)
	}
	return last, nil
}

// CountRecordsForGuide counts practice records associated with guideID.
func CountRecordsForGuide(dirPath string, guideID string) (int, error) {
	store, err := loadHistory(dirPath)
	if err != nil {
		return 0, err
	}
	count := 0
	for _, rec := range store.Records {
		if rec.GuideID == guideID {
			count++
		}
	}
	return count, nil
}

// RenameGuideRefs updates guide_id fields and curriculum guide check keys when a guide is renamed.
// The caller must hold the graph's lock.
func RenameGuideRefs(dirPath string, oldID string, newID string) (int, error) {
	files, updated, err := planHistory(dirPath, renameGuide(oldID, newID))
	if err != nil {
		return 0, err
	}
	return updated, atomicfile.WriteAll(files)
}

// PlanGuideRename returns the new contents, by path, of the files that RenameGuideRefs would change. It writes nothing.
func PlanGuideRename(dirPath string, oldID string, newID string) (map[string][]byte, error) {
	files, _, err := planHistory(dirPath, renameGuide(oldID, newID))
	return files, err
}

func renameGuide(oldID string, newID string) func(*PracticeHistoryStore) (int, bool) {
	return func(store *PracticeHistoryStore) (int, bool) {
		updated := 0
		for itemID, rec := range store.Records {
			if rec.GuideID == oldID {
				rec.GuideID = newID
				store.Records[itemID] = rec
				updated++
			}
		}
		checksChanged := renameChecks(store, "guide", oldID, newID)
		return updated, updated > 0 || checksChanged
	}
}

// DeleteRecordsForGuide removes practice records associated with guideID.
// The caller must hold the graph's lock.
func DeleteRecordsForGuide(dirPath string, guideID string) (int, error) {
	files, removed, err := planHistory(dirPath, deleteGuide(guideID))
	if err != nil {
		return 0, err
	}
	return removed, atomicfile.WriteAll(files)
}

// PlanGuideRemoval returns the new contents, by path, of the files that DeleteRecordsForGuide would change. It writes
// nothing.
func PlanGuideRemoval(dirPath string, guideID string) (map[string][]byte, error) {
	files, _, err := planHistory(dirPath, deleteGuide(guideID))
	return files, err
}

func deleteGuide(guideID string) func(*PracticeHistoryStore) (int, bool) {
	return func(store *PracticeHistoryStore) (int, bool) {
		removed := 0
		for itemID, rec := range store.Records {
			if rec.GuideID == guideID {
				delete(store.Records, itemID)
				removed++
			}
		}
		return removed, removed > 0
	}
}

// planHistory returns the new contents, by path, of the history if change reports that it changed it, and the count that
// change returns. It writes nothing.
func planHistory(dirPath string, change func(*PracticeHistoryStore) (count int, changed bool)) (map[string][]byte, int, error) {
	path := getPracticeHistoryPath(dirPath)
	if _, err := os.Stat(path); os.IsNotExist(err) {
		return nil, 0, nil
	}

	store, err := loadHistory(dirPath)
	if err != nil {
		return nil, 0, err
	}
	count, changed := change(store)
	if !changed {
		return nil, 0, nil
	}

	data, err := json.MarshalIndent(store, "", "  ")
	if err != nil {
		return nil, 0, err
	}
	return map[string][]byte{path: data}, count, nil
}

// RenameCurriculumRefs migrates all curriculum checkoff keys from oldID::* to newID::* in .practice_history.json.
// The caller must hold the graph's lock.
func RenameCurriculumRefs(dirPath string, oldID string, newID string) (int, error) {
	oldTrim := strings.TrimSpace(oldID)
	newTrim := strings.TrimSpace(newID)
	if oldTrim == "" || newTrim == "" || oldTrim == newTrim {
		return 0, nil
	}
	path := getPracticeHistoryPath(dirPath)
	if _, err := os.Stat(path); os.IsNotExist(err) {
		return 0, nil
	}

	store, err := loadHistory(dirPath)
	if err != nil {
		return 0, err
	}

	oldPrefix := oldTrim + "::"
	newPrefix := newTrim + "::"
	remapped := make(map[string]CurriculumCheckDTO, len(store.CurriculumProgress))
	migrated := 0
	for k, v := range store.CurriculumProgress {
		if strings.HasPrefix(k, oldPrefix) {
			remapped[newPrefix+strings.TrimPrefix(k, oldPrefix)] = v
			migrated++
		} else {
			remapped[k] = v
		}
	}
	if migrated == 0 {
		return 0, nil
	}
	store.CurriculumProgress = remapped

	data, err := json.MarshalIndent(store, "", "  ")
	if err != nil {
		return 0, err
	}
	if err := atomicfile.Write(path, data); err != nil {
		return 0, err
	}
	return migrated, nil
}

// DeleteCurriculumChecks removes all manual checkoff entries belonging to curriculumID
// from .practice_history.json, leaving guide and standalone quiz practice records intact.
func DeleteCurriculumChecks(dirPath string, curriculumID string) (int, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return 0, err
	}
	defer unlock()

	return DeleteCurriculumChecksLocked(dirPath, curriculumID)
}

// DeleteCurriculumChecksLocked is DeleteCurriculumChecks for a caller that already holds the graph's lock.
func DeleteCurriculumChecksLocked(dirPath string, curriculumID string) (int, error) {
	id := strings.TrimSpace(curriculumID)
	if id == "" {
		return 0, nil
	}
	path := getPracticeHistoryPath(dirPath)
	if _, err := os.Stat(path); os.IsNotExist(err) {
		return 0, nil
	}

	store, err := loadHistory(dirPath)
	if err != nil {
		return 0, err
	}

	prefix := id + "::"
	removed := 0
	for k := range store.CurriculumProgress {
		if strings.HasPrefix(k, prefix) {
			delete(store.CurriculumProgress, k)
			removed++
		}
	}
	if removed == 0 {
		return 0, nil
	}

	data, err := json.MarshalIndent(store, "", "  ")
	if err != nil {
		return 0, err
	}
	if err := atomicfile.Write(path, data); err != nil {
		return 0, err
	}
	return removed, nil
}

// renameChecks moves the curriculum checkmarks on a guide or quiz to its new name.
func renameChecks(store *PracticeHistoryStore, kind string, oldID string, newID string) (changed bool) {
	remapped := make(map[string]CurriculumCheckDTO, len(store.CurriculumProgress))
	for key, check := range store.CurriculumProgress {
		if start, ok := strings.CutSuffix(key, "::"+kind+"::"+oldID); ok {
			key = start + "::" + kind + "::" + newID
			changed = true
		}
		remapped[key] = check
	}
	store.CurriculumProgress = remapped
	return changed
}

// edit saves the changes that change makes to the history, unless it returns false.
func edit(dirPath string, change func(store *PracticeHistoryStore) (changed bool)) error {
	store, err := loadHistory(dirPath)
	if err != nil {
		return err
	}
	if !change(store) {
		return nil
	}
	data, err := json.MarshalIndent(store, "", "  ")
	if err != nil {
		return err
	}
	return atomicfile.Write(getPracticeHistoryPath(dirPath), data)
}

// DeleteRecord removes the progress on one question in items.yaml.
// The caller must hold the graph's lock.
func DeleteRecord(dirPath string, itemID string) error {
	return edit(dirPath, func(store *PracticeHistoryStore) bool {
		_, exists := store.Records[itemID]
		delete(store.Records, itemID)
		return exists
	})
}

// RenameQuizRefs moves a standalone quiz's progress, and curriculum checkmarks on it, to its new ID.
// The caller must hold the graph's lock.
func RenameQuizRefs(dirPath string, oldID string, newID string) error {
	return edit(dirPath, func(store *PracticeHistoryStore) bool {
		changed := renameChecks(store, "quiz", oldID, newID)
		remapped := make(map[string]QuizPracticeRecordDTO, len(store.QuizRecords))
		for key, record := range store.QuizRecords {
			if record.QuizID == oldID {
				key = QuizRecordKey(newID, record.ItemID)
				record.QuizID, record.Key = newID, key
				changed = true
			}
			remapped[key] = record
		}
		store.QuizRecords = remapped
		return changed
	})
}

// DeleteQuizRecords removes a standalone quiz's progress, and curriculum checkmarks on it.
// The caller must hold the graph's lock.
func DeleteQuizRecords(dirPath string, quizID string) error {
	return edit(dirPath, func(store *PracticeHistoryStore) bool {
		before := len(store.QuizRecords) + len(store.CurriculumProgress)
		maps.DeleteFunc(store.QuizRecords, func(_ string, record QuizPracticeRecordDTO) bool { return record.QuizID == quizID })
		maps.DeleteFunc(store.CurriculumProgress, func(key string, _ CurriculumCheckDTO) bool {
			return strings.HasSuffix(key, "::quiz::"+quizID)
		})
		return len(store.QuizRecords)+len(store.CurriculumProgress) != before
	})
}
