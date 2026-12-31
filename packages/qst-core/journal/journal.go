// Package journal reads and saves a reader's own notes on a graph's guides.
package journal

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/graphlock"
	"github.com/Carter907/quest/packages/qst-core/revision"
)

// FileName is hidden so that graphs are shared and published without it.
const FileName = ".notes.json"

// ErrNotFound means that the graph has no note with that ID.
var ErrNotFound = errors.New("note not found")

// ErrInvalid means that a note can't be saved as it is.
var ErrInvalid = errors.New("invalid note")

// timeFormat matches JavaScript's Date.toISOString, which the web viewer saves notes with.
const timeFormat = "2006-01-02T15:04:05.000Z"

// Note is about some passages of a guide, or the whole guide if it has none.
type Note struct {
	ID        string    `json:"id"`
	GuideID   string    `json:"guide_id"`
	Passages  []Passage `json:"passages,omitempty"`
	Text      string    `json:"text"` // Markdown
	CreatedAt string    `json:"created_at"`
	// UpdatedAt also identifies this version of the note.
	UpdatedAt string `json:"updated_at"`
}

// Passage is a range of lines in a guide's body.
type Passage struct {
	Start int `json:"start"`
	End   int `json:"end"`
	// Quote is what the lines said, to find them again after the guide is edited.
	Quote string `json:"quote"`
}

type journalFile struct {
	Notes map[string]Note `json:"notes"`
}

func load(dirPath string) (*journalFile, error) {
	file := &journalFile{}
	data, err := os.ReadFile(filepath.Join(dirPath, FileName))
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	} else if err == nil {
		if err := json.Unmarshal(data, file); err != nil {
			return nil, fmt.Errorf("can't read %s: %w", FileName, err)
		}
	}
	if file.Notes == nil {
		file.Notes = make(map[string]Note)
	}
	return file, nil
}

func (f *journalFile) encode() ([]byte, error) {
	return json.MarshalIndent(f, "", "  ")
}

func (f *journalFile) write(dirPath string) error {
	data, err := f.encode()
	if err != nil {
		return err
	}
	return atomicfile.Write(filepath.Join(dirPath, FileName), data)
}

// All returns every note in the graph, by ID.
func All(dirPath string) (map[string]Note, error) {
	file, err := load(dirPath)
	if err != nil {
		return nil, err
	}
	return file.Notes, nil
}

// CountByGuide returns how many notes each guide has. It includes guides that no longer exist.
func CountByGuide(dirPath string) (map[string]int, error) {
	file, err := load(dirPath)
	if err != nil {
		return nil, err
	}
	counts := make(map[string]int)
	for _, note := range file.Notes {
		counts[note.GuideID]++
	}
	return counts, nil
}

// Save adds the note if it has no ID, or else replaces the one that does. To replace a note, UpdatedAt must be from when
// it was read. If the note has changed since, Save returns revision.ErrChanged. Save sets the ID and both times.
func Save(dirPath string, note Note) (*Note, error) {
	if err := note.check(); err != nil {
		return nil, err
	}
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	file, err := load(dirPath)
	if err != nil {
		return nil, err
	}
	if note.ID == "" {
		note.ID = rand.Text()
		note.UpdatedAt = nextVersion("")
		note.CreatedAt = note.UpdatedAt
	} else {
		saved, ok := file.Notes[note.ID]
		if !ok {
			return nil, ErrNotFound
		}
		if note.UpdatedAt != saved.UpdatedAt {
			return nil, revision.ErrChanged
		}
		note.CreatedAt = saved.CreatedAt
		note.UpdatedAt = nextVersion(saved.UpdatedAt)
	}
	file.Notes[note.ID] = note
	if err := file.write(dirPath); err != nil {
		return nil, err
	}
	return &note, nil
}

// nextVersion returns the time now, or just after the last version if the clock hasn't passed it.
func nextVersion(last string) string {
	now := time.Now().UTC().Truncate(time.Millisecond)
	if t, err := time.Parse(time.RFC3339, last); err == nil && !now.After(t) {
		now = t.Add(time.Millisecond)
	}
	return now.Format(timeFormat)
}

func (n Note) check() error {
	if strings.TrimSpace(n.GuideID) == "" {
		return fmt.Errorf("%w: it needs a guide", ErrInvalid)
	}
	if strings.TrimSpace(n.Text) == "" {
		return fmt.Errorf("%w: it has no text", ErrInvalid)
	}
	for _, p := range n.Passages {
		if p.Start < 1 || p.End < p.Start {
			return fmt.Errorf("%w: lines %d-%d aren't a range", ErrInvalid, p.Start, p.End)
		}
		if strings.TrimSpace(p.Quote) == "" {
			return fmt.Errorf("%w: lines %d-%d have no quote", ErrInvalid, p.Start, p.End)
		}
	}
	return nil
}

// Delete removes a note. updatedAt must be from when it was read, as in Save.
func Delete(dirPath string, id string, updatedAt string) error {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return err
	}
	defer unlock()

	file, err := load(dirPath)
	if err != nil {
		return err
	}
	saved, ok := file.Notes[id]
	if !ok {
		return ErrNotFound
	}
	if updatedAt != saved.UpdatedAt {
		return revision.ErrChanged
	}
	delete(file.Notes, id)
	return file.write(dirPath)
}

// RenameGuideRefs moves a guide's notes to its new name. Each becomes a new version, or a page opened before the rename
// could save it under the old name. The caller must hold the graph's lock.
func RenameGuideRefs(dirPath string, oldID string, newID string) error {
	files, err := PlanGuideRename(dirPath, oldID, newID)
	if err != nil {
		return err
	}
	return atomicfile.WriteAll(files)
}

// PlanGuideRename returns the new contents, by path, of the files that RenameGuideRefs would change. It writes nothing.
func PlanGuideRename(dirPath string, oldID string, newID string) (map[string][]byte, error) {
	file, err := load(dirPath)
	if err != nil {
		return nil, err
	}
	changed := false
	for id, note := range file.Notes {
		if note.GuideID == oldID {
			note.GuideID, note.UpdatedAt = newID, nextVersion(note.UpdatedAt)
			file.Notes[id] = note
			changed = true
		}
	}
	if !changed {
		return nil, nil
	}
	data, err := file.encode()
	if err != nil {
		return nil, err
	}
	return map[string][]byte{filepath.Join(dirPath, FileName): data}, nil
}
