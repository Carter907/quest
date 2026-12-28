package webserver

import (
	"bufio"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestReadVersion(t *testing.T) {
	dir, _ := demoGraph(t)
	writeFiles(t, dir, map[string]string{"node_modules/a/readme.md": "x", ".git/HEAD": "x"})
	const (
		nothing = "nothing"
		files   = "files"
		both    = "files and images"
	)
	for _, tt := range []struct{ name, want string }{
		{"basics/What is a loop.md", files},
		{"basics/New.md", files},
		{"items.yaml", files},
		{"quizzes/first.yaml", files},
		{"curriculums/one.yaml", files},
		{".materials/lost.pdf", files},
		{"basics/images/loop.svg", both},
		{"basics/images/new.PNG", both},
		{".practice_history.json", nothing},
		{".plans/course.md", nothing},
		{".git/HEAD", nothing},
		{"node_modules/a/readme.md", nothing},
	} {
		before := readVersion(dir)
		if again := readVersion(dir); again != before {
			t.Fatalf("version changed on its own: %v, %v", before, again)
		}
		writeFiles(t, dir, map[string]string{tt.name: "changed to something longer than it was before, so that its size differs too"})
		after := readVersion(dir)
		got := nothing
		if after.Images != before.Images {
			got = both
		} else if after.Files != before.Files {
			got = files
		}
		if got != tt.want {
			t.Errorf("%s: changed %s, want %s", tt.name, got, tt.want)
		}
	}

	before := readVersion(dir)
	if err := os.Remove(filepath.Join(dir, "basics", "New.md")); err != nil {
		t.Fatal(err)
	}
	if readVersion(dir).Files == before.Files {
		t.Error("didn't notice a deleted file")
	}
}

func TestWatchGraph(t *testing.T) {
	dir, h := demoGraph(t)
	server := httptest.NewServer(h)
	defer server.Close()
	watch := func(target string) *http.Response {
		r, err := http.NewRequest("GET", server.URL+target, nil)
		if err != nil {
			t.Fatal(err)
		}
		r.Host = testHost
		r.AddCookie(&http.Cookie{Name: "quest_4180", Value: testToken})
		res, err := (&http.Client{Timeout: 20 * time.Second}).Do(r)
		if err != nil {
			t.Fatal(err)
		}
		return res
	}

	missing := watch("/api/libraries/open/graphs/other/changes")
	_ = missing.Body.Close()
	if missing.StatusCode != http.StatusNotFound {
		t.Errorf("another graph: got %d", missing.StatusCode)
	}
	if w := send(h, "GET", demoURL+"/changes", func(r *http.Request) { r.Header.Del("Cookie") }); w.Code != http.StatusUnauthorized {
		t.Errorf("without the cookie: got %d", w.Code)
	}

	res := watch(demoURL + "/changes")
	defer func() { _ = res.Body.Close() }()
	if got := res.Header.Get("Content-Type"); got != "text/event-stream" {
		t.Errorf("Content-Type: %s", got)
	}
	lines := bufio.NewScanner(res.Body)
	next := func() graphVersion {
		t.Helper()
		for lines.Scan() {
			if data, ok := strings.CutPrefix(lines.Text(), "data: "); ok {
				var version graphVersion
				if err := json.Unmarshal([]byte(data), &version); err != nil {
					t.Fatal(err)
				}
				return version
			}
		}
		t.Fatalf("no update: %v", lines.Err())
		return graphVersion{}
	}

	if got := next(); got != readVersion(dir) {
		t.Errorf("first version: %v", got)
	}
	// Saved progress isn't a change, so the next update has to be the one for the guide.
	writeFiles(t, dir, map[string]string{".practice_history.json": "{}"})
	time.Sleep(3 * checkInterval)
	writeFiles(t, dir, map[string]string{"basics/What is a loop.md": "# Loops, again\n"})
	if got := next(); got != readVersion(dir) {
		t.Errorf("after an edit: %v", got)
	}
}
