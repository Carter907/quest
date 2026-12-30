package webserver

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/Carter907/quest/apps/local/internal/library"
)

const (
	testHost  = "127.0.0.1:4180"
	testToken = "test-token"
)

var testApp = fstest.MapFS{
	"index.html":    {Data: []byte("<title>Quest</title>")},
	"assets/app.js": {Data: []byte("app")},
}

// testViewer makes the websites that users download.
var testViewer = fstest.MapFS{
	"index.html":       {Data: []byte(`<meta name="robots" content="noindex, nofollow" /><script src="./assets/viewer.js"></script>`)},
	"assets/viewer.js": {Data: []byte("viewer")},
}

func writeFiles(t *testing.T, root string, files map[string]string) {
	t.Helper()
	for name, content := range files {
		path := filepath.Join(root, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func openTestLibrary(t *testing.T, root string) *library.Library {
	t.Helper()
	lib, err := library.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	return lib
}

func testRecent(t *testing.T) *library.Recent {
	return library.NewRecent(filepath.Join(t.TempDir(), "recent.json"))
}

func testOpened(t *testing.T) *library.Opened {
	return library.NewOpened(filepath.Join(t.TempDir(), "opened.json"))
}

// testLibrary is the ID of the library in testHandler, so that tests don't depend on where their folders are.
const testLibrary = "open"

func testHandler(t *testing.T, root string) http.Handler {
	h := newHandler(openTestLibrary(t, root), testRecent(t), testOpened(t), filepath.Join(t.TempDir(), "learners"), testApp, testViewer, 4180, testToken)
	id := libraryID(root)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.URL.Path = strings.Replace(r.URL.Path, "/libraries/"+testLibrary+"/", "/libraries/"+id+"/", 1)
		r.URL.RawPath = strings.Replace(r.URL.RawPath, "/libraries/"+testLibrary+"/", "/libraries/"+id+"/", 1)
		h.ServeHTTP(w, r)
	})
}

// send makes a request as the app's own page would. Each change alters it first.
func send(h http.Handler, method string, target string, changes ...func(*http.Request)) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, target, nil)
	if method != "GET" {
		r.Header.Set("Origin", "http://"+testHost)
	}
	r.Host = testHost
	r.AddCookie(&http.Cookie{Name: "quest_4180", Value: testToken})
	for _, change := range changes {
		change(r)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestRefusesOtherSites(t *testing.T) {
	h := testHandler(t, t.TempDir())
	host := func(value string) func(*http.Request) { return func(r *http.Request) { r.Host = value } }
	origin := func(values ...string) func(*http.Request) {
		return func(r *http.Request) { r.Header["Origin"] = values }
	}
	cookie := func(value string) func(*http.Request) {
		return func(r *http.Request) { r.Header.Set("Cookie", value) }
	}

	for name, tt := range map[string]struct {
		change func(*http.Request)
		want   int
	}{
		"own page":              {func(*http.Request) {}, http.StatusOK},
		"own origin":            {origin("http://" + testHost), http.StatusOK},
		"localhost":             {host("localhost:4180"), http.StatusOK},
		"another domain":        {host("evil.example:4180"), http.StatusForbidden},
		"longer domain":         {host("127.0.0.1:4180.evil.example"), http.StatusForbidden},
		"another port":          {host("127.0.0.1:4181"), http.StatusForbidden},
		"no host":               {host(""), http.StatusForbidden},
		"another origin":        {origin("https://evil.example"), http.StatusForbidden},
		"hidden origin":         {origin("null"), http.StatusForbidden},
		"another local app":     {origin("http://127.0.0.1:5173"), http.StatusForbidden},
		"two origins":           {origin("http://"+testHost, "https://evil.example"), http.StatusForbidden},
		"no cookie":             {cookie(""), http.StatusUnauthorized},
		"wrong token":           {cookie("quest_4180=other"), http.StatusUnauthorized},
		"empty token":           {cookie("quest_4180="), http.StatusUnauthorized},
		"another copy's cookie": {cookie("quest_4181=" + testToken), http.StatusUnauthorized},
	} {
		w := send(h, "GET", "/api/library", tt.change)
		if w.Code != tt.want {
			t.Errorf("%s: got %d, want %d", name, w.Code, tt.want)
		}
		if got := w.Header().Get("Access-Control-Allow-Origin"); got != "" {
			t.Errorf("%s: lets %s read the answer", name, got)
		}
		if w.Code != http.StatusOK && strings.Contains(w.Body.String(), "path") {
			t.Errorf("%s: refusal shows the library: %s", name, w.Body)
		}
	}

	// These apply to the app's files and to opening the link too.
	for _, target := range []string{"/", "/open?token=" + testToken} {
		for _, change := range []func(*http.Request){host("evil.example"), origin("https://evil.example")} {
			if w := send(h, "GET", target, change); w.Code != http.StatusForbidden || w.Header().Get("Set-Cookie") != "" {
				t.Errorf("%s from another site: got %d, %v", target, w.Code, w.Header())
			}
		}
	}
}

func TestOpen(t *testing.T) {
	h := testHandler(t, t.TempDir())
	w := send(h, "GET", "/open?token="+testToken)
	if w.Code != http.StatusSeeOther || w.Header().Get("Location") != "/" {
		t.Errorf("got %d to %q", w.Code, w.Header().Get("Location"))
	}
	if got, want := w.Header().Get("Set-Cookie"), "quest_4180=test-token; Path=/; HttpOnly; SameSite=Strict"; got != want {
		t.Errorf("Set-Cookie = %q, want %q", got, want)
	}
	for _, target := range []string{"/open", "/open?token=", "/open?token=other"} {
		if w := send(h, "GET", target); w.Code != http.StatusForbidden || w.Header().Get("Set-Cookie") != "" {
			t.Errorf("%s: got %d, %v", target, w.Code, w.Header())
		}
	}
}

func TestServesApp(t *testing.T) {
	root := t.TempDir()
	writeFiles(t, root, map[string]string{"secret.txt": "secret"})
	h := testHandler(t, root)
	signedOut := func(r *http.Request) { r.Header.Del("Cookie") }

	w := send(h, "GET", "/", signedOut)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "Quest") {
		t.Errorf("page: got %d %q", w.Code, w.Body)
	}
	if !strings.Contains(w.Header().Get("Content-Security-Policy"), "default-src 'self'") {
		t.Errorf("no content security policy: %v", w.Header())
	}
	for _, target := range []string{"/graphs/My%20demo", "/studio/My%20demo", "/studio/My%20demo/guide/A%2FB", "/graphs/demo/guide/C%2FC%2B%2B?lines=4", "/graphs/demo/guide/index.html"} {
		if inside := send(h, "GET", target, signedOut); inside.Code != http.StatusOK || inside.Body.String() != w.Body.String() ||
			inside.Header().Get("Content-Type") != "text/html; charset=utf-8" {
			t.Errorf("%s: got %d %q, %v", target, inside.Code, inside.Body, inside.Header())
		}
	}
	if w := send(h, "GET", "/assets/app.js", signedOut); w.Code != http.StatusOK || w.Body.String() != "app" {
		t.Errorf("script: got %d %q", w.Code, w.Body)
	}
	for _, tt := range []struct {
		method, target string
		want           int
	}{
		{"GET", "/secret.txt", http.StatusNotFound},
		{"GET", "/api/nope", http.StatusNotFound},
		{"POST", "/api/nope", http.StatusNotFound},
		{"GET", "/api/libraries/open/nope", http.StatusNotFound},
		{"GET", "/api/libraries/other/graphs", http.StatusGone},
		{"GET", "/api/graphs/demo", http.StatusNotFound},
		{"POST", "/", http.StatusMethodNotAllowed},
	} {
		if w := send(h, tt.method, tt.target); w.Code != tt.want {
			t.Errorf("%s %s: got %d, want %d", tt.method, tt.target, w.Code, tt.want)
		}
	}
}

func get[T any](t *testing.T, h http.Handler, target string) T {
	t.Helper()
	w := send(h, "GET", target)
	var got T
	if err := json.Unmarshal(w.Body.Bytes(), &got); w.Code != http.StatusOK || err != nil {
		t.Fatalf("%s: got %d %q, %v", target, w.Code, w.Body, err)
	}
	return got
}

func getGraphs(t *testing.T, h http.Handler) []graphSummaryDTO {
	t.Helper()
	return get[[]graphSummaryDTO](t, h, "/api/libraries/open/graphs")
}

func TestGraphs(t *testing.T) {
	root := filepath.Join(t.TempDir(), "My library")
	writeFiles(t, root, map[string]string{
		"demo/manifest.yaml":        "format: 4\ntitle: Demo\ndescription: A test\nsubjects: [Law, Data and AI]\nscopes: [concept]\n",
		"demo/Loops.md":             "---\nscope: concept\n---\n# Loops\n",
		"demo/items.yaml":           "items: [{id: q1, guide_id: Loops, type: essay, prompt: Why}, {id: q2, guide_id: Loops, type: essay, prompt: How}]\n",
		"demo/quizzes/first.yaml":   "title: First\nitems: [{id: a, type: essay, prompt: Why}]\n",
		"demo/curriculums/one.yaml": "title: One\nunits: [{id: u1, title: Start}]\n",
		"bad/manifest.yaml":         "title: Bad\nscopes: [concept]\n",
		"bad/items.yaml":            "items: [",
		"bad/quizzes/broken.yaml":   "title: [",
		"lost/manifest.yaml":        "title: [",
		"empty/manifest.yaml":       "title: Empty\nscopes: [concept]\n",
		"not-a-graph/notes.md":      "# Notes",
	})

	h := testHandler(t, root)
	if got, want := get[libraryDTO](t, h, "/api/library"), (libraryDTO{ID: libraryID(root), Name: "My library", Path: root}); got != want {
		t.Errorf("library: got %+v, want %+v", got, want)
	}
	got := getGraphs(t, h)
	if len(got) != 4 {
		t.Fatalf("got %+v", got)
	}
	// The editor can still open a graph if only its study files are broken.
	if bad := got[0]; bad.Title != "Bad" || !bad.CanEdit || !strings.Contains(bad.Problem, "items.yaml") || !strings.Contains(bad.Problem, "broken.yaml") {
		t.Errorf("graph with broken study files: %+v", bad)
	}
	if lost := got[3]; lost.Name != "lost" || lost.Title != "lost" || lost.CanEdit || lost.Subjects == nil || !strings.Contains(lost.Problem, "manifest") {
		t.Errorf("graph with a broken manifest: %+v", lost)
	}
	want := []graphSummaryDTO{
		{Name: "demo", Title: "Demo", Description: "A test", Subjects: []string{"Law", "Data and AI"}, GuideCount: 1, QuestionCount: 2, QuizCount: 1, CurriculumCount: 1, CanEdit: true},
		{Name: "empty", Title: "Empty", Subjects: []string{}, CanEdit: true},
	}
	if !reflect.DeepEqual(got[1:3], want) {
		t.Errorf("got %+v, want %+v", got[1:3], want)
	}

	// A single graph is a library of one, and an empty folder a library of none.
	single := testHandler(t, filepath.Join(root, "demo"))
	if got := getGraphs(t, single); !reflect.DeepEqual(got, want[:1]) || !get[libraryDTO](t, single, "/api/library").IsGraph {
		t.Errorf("single graph: %+v", got)
	}
	if got := getGraphs(t, testHandler(t, t.TempDir())); got == nil || len(got) != 0 {
		t.Errorf("empty folder: %+v", got)
	}
}

func TestLibraryHidesFilesOutsideIt(t *testing.T) {
	parent := t.TempDir()
	writeFiles(t, parent, map[string]string{
		"secret.md":              "---\nscope: private-detail\n---\n",
		"lib/demo/manifest.yaml": "title: Demo\nscopes: [concept]\n",
	})
	if err := os.Symlink(filepath.Join(parent, "secret.md"), filepath.Join(parent, "lib", "demo", "Linked.md")); err != nil {
		t.Skip(err)
	}
	got := getGraphs(t, testHandler(t, filepath.Join(parent, "lib")))
	if len(got) != 1 || got[0].CanEdit || !strings.Contains(got[0].Problem, "outside the library") || strings.Contains(got[0].Problem, "private-detail") {
		t.Errorf("got %+v", got)
	}
}

func TestRun(t *testing.T) {
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	root := t.TempDir()
	writeFiles(t, root, map[string]string{"demo/manifest.yaml": "title: Demo\n"})
	out, in := io.Pipe()
	stopped := make(chan error, 1)
	go func() {
		stopped <- Run(ctx, openTestLibrary(t, root), testRecent(t), testOpened(t), t.TempDir(), testApp, testViewer, 0, in)
		_ = in.Close()
	}()

	var link *url.URL
	lines := bufio.NewScanner(out)
	for link == nil && lines.Scan() {
		if text := strings.TrimSpace(lines.Text()); strings.HasPrefix(text, "http") {
			var err error
			if link, err = url.Parse(text); err != nil {
				t.Fatal(err)
			}
		}
	}
	if link == nil {
		t.Fatalf("no link printed: %v", <-stopped)
	}
	if link.Hostname() != "127.0.0.1" || len(link.Query().Get("token")) < 20 {
		t.Errorf("printed %s", link)
	}
	go func() { _, _ = io.Copy(io.Discard, out) }()

	// Follow the link as a browser would, then use the API with the cookie it gave.
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Jar: jar, Timeout: 5 * time.Second}
	for _, target := range []string{link.String(), "http://" + link.Host + "/api/library"} {
		res, err := client.Get(target)
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
		if res.StatusCode != http.StatusOK || res.Request.URL.RawQuery != "" {
			t.Errorf("%s: got %d at %s", target, res.StatusCode, res.Request.URL)
		}
	}

	// Browsers open spare connections. One that was never used mustn't hold up stopping.
	spare, err := net.Dial("tcp", link.Host)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = spare.Close() }()
	// A page that watches for changes mustn't either.
	watching, err := client.Get("http://" + link.Host + "/api/libraries/" + libraryID(root) + "/graphs/demo/changes")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = watching.Body.Close() }()

	stop()
	start := time.Now()
	if _, err := io.Copy(io.Discard, watching.Body); err != nil || time.Since(start) > time.Second {
		t.Errorf("the watching page was cut off after %v: %v", time.Since(start), err)
	}
	select {
	case err := <-stopped:
		if err != nil {
			t.Errorf("didn't stop cleanly: %v", err)
		}
	case <-time.After(10 * time.Second):
		t.Error("didn't stop")
	}
}

func TestRunWithoutBuiltParts(t *testing.T) {
	missing := fstest.MapFS{".keep": {}}
	for name, parts := range map[string][2]fstest.MapFS{"app": {missing, testViewer}, "viewer": {testApp, missing}} {
		err := Run(context.Background(), openTestLibrary(t, t.TempDir()), testRecent(t), testOpened(t), t.TempDir(), parts[0], parts[1], 0, io.Discard)
		if err == nil || !strings.Contains(err.Error(), "make build-local") {
			t.Errorf("no %s: got %v", name, err)
		}
	}
}
