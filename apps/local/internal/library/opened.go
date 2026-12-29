package library

import (
	"encoding/json"
	"errors"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// Opened remembers when the user last opened each graph, in a file of their own. The dates stay out of the graphs, which
// may be shared.
type Opened struct {
	file string
	mu   sync.Mutex
}

func NewOpened(file string) *Opened {
	return &Opened{file: file}
}

// OpenedDates are the times that graphs were last opened, by folder.
type OpenedDates map[string]time.Time

// Of returns when the graph in dir was last opened, or the zero time.
func (d OpenedDates) Of(dir string) time.Time {
	return d[realFolder(dir)]
}

// Dates returns every saved date. A file that can't be read counts as empty, because opening a graph again is all it
// takes to bring its date back.
func (o *Opened) Dates() OpenedDates {
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.dates()
}

func (o *Opened) dates() OpenedDates {
	dates := OpenedDates{}
	data, err := os.ReadFile(o.file)
	if err != nil || json.Unmarshal(data, &dates) != nil || dates == nil {
		return OpenedDates{}
	}
	return dates
}

// Add saves that the graph in dir was opened at the given time, and forgets graphs whose folders are gone.
func (o *Opened) Add(dir string, at time.Time) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	dates := o.dates()
	maps.DeleteFunc(dates, func(folder string, _ time.Time) bool {
		_, err := os.Stat(folder)
		return errors.Is(err, fs.ErrNotExist)
	})
	dates[realFolder(dir)] = at.UTC().Truncate(time.Second)
	return savePrivate(o.file, dates)
}

// realFolder gives a folder the same path however the user reached it, such as through a link.
func realFolder(dir string) string {
	if real, err := filepath.EvalSymlinks(dir); err == nil {
		return real
	}
	return dir
}
