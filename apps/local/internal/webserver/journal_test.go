package webserver

import (
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/journal"
)

const journalURL = demoURL + "/journal"

func TestJournal(t *testing.T) {
	dir, h := demoGraph(t)
	if got := get[map[string]journal.Note](t, h, journalURL); len(got) != 0 {
		t.Errorf("before writing: %v", got)
	}

	entry := journalEntry{
		GuideID: "What is a loop", Passages: []journal.Passage{{Start: 1, End: 1, Quote: "# Loops"}}, Text: "Why `#include <stdio.h>`?",
	}
	made := sendEditFor[journal.Note](t, h, "POST", journalURL, entry)
	if made.ID == "" || made.Text != entry.Text || !reflect.DeepEqual(made.Passages, entry.Passages) {
		t.Errorf("made %+v", made)
	}

	entry.Text, entry.UpdatedAt = "Clearer", made.UpdatedAt
	edited := sendEditFor[journal.Note](t, h, "PUT", journalURL+"/"+made.ID, entry)
	if got := get[map[string]journal.Note](t, h, journalURL); !reflect.DeepEqual(got, map[string]journal.Note{made.ID: edited}) {
		t.Errorf("notes: %+v, want %+v", got, edited)
	}
	// The notes are in the graph, where renames and deletes look for them.
	if saved, err := journal.All(dir); err != nil || saved[made.ID].Text != "Clearer" {
		t.Errorf("saved: %+v, %v", saved, err)
	}

	// entry still has the first version's time.
	for method, target := range map[string]string{"PUT": "/" + made.ID, "POST": "/" + made.ID + "/delete"} {
		var in any = entry
		if method == "POST" {
			in = journalDeletion{made.UpdatedAt}
		}
		if w := send(h, method, journalURL+target, body(toJSON(t, in))); w.Code != http.StatusConflict {
			t.Errorf("%s of an old version: got %d %q", target, w.Code, w.Body)
		}
	}

	sendEditFor[struct{}](t, h, "POST", journalURL+"/"+made.ID+"/delete", journalDeletion{edited.UpdatedAt})
	if got := get[map[string]journal.Note](t, h, journalURL); len(got) != 0 {
		t.Errorf("after deleting: %v", got)
	}
}

func TestJournalRefusals(t *testing.T) {
	dir, h := demoGraph(t)
	const good = `{"guide_id":"What is a loop","text":"x"}`
	asIs := func(*http.Request) {}
	for name, tt := range map[string]struct {
		method, target, body string
		change               func(*http.Request)
		want                 int
	}{
		"another site":    {"POST", journalURL, good, func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }, http.StatusForbidden},
		"no cookie":       {"POST", journalURL, good, func(r *http.Request) { r.Header.Del("Cookie") }, http.StatusUnauthorized},
		"another graph":   {"POST", "/api/libraries/open/graphs/other/journal", good, asIs, http.StatusNotFound},
		"no text":         {"POST", journalURL, `{"guide_id":"What is a loop","text":" "}`, asIs, http.StatusBadRequest},
		"backward lines":  {"POST", journalURL, `{"guide_id":"x","text":"x","passages":[{"start":3,"end":1,"quote":"q"}]}`, asIs, http.StatusBadRequest},
		"unknown field":   {"POST", journalURL, `{"guide_id":"x","text":"x","colour":"red"}`, asIs, http.StatusBadRequest},
		"no version":      {"PUT", journalURL + "/n", good, asIs, http.StatusBadRequest},
		"missing note":    {"PUT", journalURL + "/n", `{"guide_id":"x","text":"x","updated_at":"then"}`, asIs, http.StatusNotFound},
		"missing, delete": {"POST", journalURL + "/n/delete", `{"updated_at":"then"}`, asIs, http.StatusNotFound},
	} {
		if w := send(h, tt.method, tt.target, body(tt.body), tt.change); w.Code != tt.want {
			t.Errorf("%s: got %d %q, want %d", name, w.Code, w.Body, tt.want)
		}
	}
	path := filepath.Join(dir, journal.FileName)
	if _, err := os.Lstat(path); !os.IsNotExist(err) {
		t.Errorf("a refused request saved a note: %v", err)
	}

	writeFiles(t, dir, map[string]string{journal.FileName: "{oops"})
	if w := send(h, "POST", journalURL, body(good)); w.Code != http.StatusInternalServerError {
		t.Errorf("damaged file: got %d %q", w.Code, w.Body)
	}
	if got := readFile(t, path); got != "{oops" {
		t.Errorf("damaged file became %q", got)
	}
}

func TestJournalStaysInTheGraph(t *testing.T) {
	dir, h := demoGraph(t)
	outside := filepath.Join(t.TempDir(), "private.json")
	const private = `{"notes":{"n":{"id":"n","guide_id":"x","text":"private"}}}`
	if err := os.WriteFile(outside, []byte(private), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(dir, journal.FileName)); err != nil {
		t.Skip(err) // Windows may not allow it
	}
	if w := send(h, "GET", journalURL); w.Code == http.StatusOK || strings.Contains(w.Body.String(), `"text"`) {
		t.Errorf("read: got %d %q", w.Code, w.Body)
	}
	if w := send(h, "POST", journalURL, body(`{"guide_id":"x","text":"new"}`)); w.Code == http.StatusOK {
		t.Errorf("write: got %d %q", w.Code, w.Body)
	}
	if got := readFile(t, outside); got != private {
		t.Errorf("the file outside became %q", got)
	}
}
