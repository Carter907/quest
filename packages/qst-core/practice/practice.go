package practice

import (
	"encoding/json"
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

// GetRecord returns a practice record for a specific question item.
func GetRecord(dirPath string, itemID string) (*PracticeRecordDTO, error) {
	store, err := loadHistory(dirPath)
	if err != nil {
		return nil, err
	}
	if rec, exists := store.Records[itemID]; exists {
		return &rec, nil
	}
	return nil, nil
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

// GetQuizRecord returns a practice record for a specific standalone quiz question.
func GetQuizRecord(dirPath string, quizID string, itemID string) (*QuizPracticeRecordDTO, error) {
	store, err := loadHistory(dirPath)
	if err != nil {
		return nil, err
	}
	if rec, exists := store.QuizRecords[QuizRecordKey(quizID, itemID)]; exists {
		return &rec, nil
	}
	return nil, nil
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
	path := getPracticeHistoryPath(dirPath)
	if _, err := os.Stat(path); os.IsNotExist(err) {
		return 0, nil
	}

	store, err := loadHistory(dirPath)
	if err != nil {
		return 0, err
	}

	updated := 0
	for itemID, rec := range store.Records {
		if rec.GuideID == oldID {
			rec.GuideID = newID
			store.Records[itemID] = rec
			updated++
		}
	}

	oldSuffix := "::guide::" + oldID
	newSuffix := "::guide::" + newID
	remapped := make(map[string]CurriculumCheckDTO, len(store.CurriculumProgress))
	currChanged := false
	for k, v := range store.CurriculumProgress {
		if strings.HasSuffix(k, oldSuffix) {
			remapped[strings.TrimSuffix(k, oldSuffix)+newSuffix] = v
			currChanged = true
		} else {
			remapped[k] = v
		}
	}
	if currChanged {
		store.CurriculumProgress = remapped
	}

	if updated == 0 && !currChanged {
		return 0, nil
	}

	data, err := json.MarshalIndent(store, "", "  ")
	if err != nil {
		return 0, err
	}
	if err := atomicfile.Write(path, data); err != nil {
		return 0, err
	}
	return updated, nil
}

// DeleteRecordsForGuide removes practice records associated with guideID.
// The caller must hold the graph's lock.
func DeleteRecordsForGuide(dirPath string, guideID string) (int, error) {
	path := getPracticeHistoryPath(dirPath)
	if _, err := os.Stat(path); os.IsNotExist(err) {
		return 0, nil
	}

	store, err := loadHistory(dirPath)
	if err != nil {
		return 0, err
	}

	removed := 0
	for itemID, rec := range store.Records {
		if rec.GuideID == guideID {
			delete(store.Records, itemID)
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

// CountCurriculumChecks counts saved manual checkoff entries belonging to curriculumID.
func CountCurriculumChecks(dirPath string, curriculumID string) (int, error) {
	id := strings.TrimSpace(curriculumID)
	if id == "" {
		return 0, nil
	}
	store, err := loadHistory(dirPath)
	if err != nil {
		return 0, err
	}
	prefix := id + "::"
	count := 0
	for k, v := range store.CurriculumProgress {
		if strings.HasPrefix(k, prefix) && v.Completed {
			count++
		}
	}
	return count, nil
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
