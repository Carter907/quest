package webserver

import (
	"net/http"
	"path/filepath"

	"github.com/Carter907/quest/packages/qst-core/journal"
)

// journalEntry is a reader's note as the page sends it. UpdatedAt is from when the page read the note.
type journalEntry struct {
	GuideID   string            `json:"guide_id"`
	Passages  []journal.Passage `json:"passages"`
	Text      string            `json:"text"`
	UpdatedAt string            `json:"updated_at"`
}

type journalDeletion struct {
	UpdatedAt string `json:"updated_at"`
}

func checkJournal(dir string) error {
	return checkFile(dir, filepath.Join(dir, journal.FileName))
}

func loadJournal(dir string, _ *http.Request) (map[string]journal.Note, error) {
	if err := checkJournal(dir); err != nil {
		return nil, err
	}
	return journal.All(dir)
}

func createJournalEntry(dir string, _ *http.Request, in journalEntry) (*journal.Note, error) {
	if err := checkJournal(dir); err != nil {
		return nil, err
	}
	return journal.Save(dir, journal.Note{GuideID: in.GuideID, Passages: in.Passages, Text: in.Text})
}

func saveJournalEntry(dir string, r *http.Request, in journalEntry) (*journal.Note, error) {
	if err := need("updated_at", in.UpdatedAt); err != nil {
		return nil, err
	}
	if err := checkJournal(dir); err != nil {
		return nil, err
	}
	return journal.Save(dir, journal.Note{
		ID: r.PathValue("entry"), GuideID: in.GuideID, Passages: in.Passages, Text: in.Text, UpdatedAt: in.UpdatedAt,
	})
}

func deleteJournalEntry(dir string, r *http.Request, in journalDeletion) (struct{}, error) {
	if err := need("updated_at", in.UpdatedAt); err != nil {
		return struct{}{}, err
	}
	if err := checkJournal(dir); err != nil {
		return struct{}{}, err
	}
	return struct{}{}, journal.Delete(dir, r.PathValue("entry"), in.UpdatedAt)
}
