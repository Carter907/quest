// Package webserver serves the browser app and its API to a browser on this computer.
//
// Any website open in that browser can send requests here too, so the API needs a cookie that only the link printed in
// the terminal can set. It never allows requests from other sites, and never makes requests of its own.
package webserver

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"strconv"
	"time"

	"github.com/Carter907/quest/apps/local/internal/library"
)

const contentSecurityPolicy = "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; " +
	"img-src 'self' data: https:; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'"

// Run serves the library until ctx ends. It prints the link that opens the app to out. A port of 0 picks a free one.
func Run(ctx context.Context, lib *library.Library, app fs.FS, port int, out io.Writer) error {
	if _, err := fs.Stat(app, "index.html"); err != nil {
		return errors.New(`this quest was built without the browser app: run "make build-local" in the quest repository`)
	}
	// Only this computer can reach 127.0.0.1.
	listener, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
	if err != nil {
		return fmt.Errorf("can't use port %d, so try another with --port: %w", port, err)
	}
	port = listener.Addr().(*net.TCPAddr).Port
	token := rand.Text()
	server := &http.Server{
		Handler:           newHandler(lib, app, port, token),
		ReadHeaderTimeout: 10 * time.Second,
		// Pages that watch for changes keep a request open, which has to end when quest stops.
		BaseContext: func(net.Listener) context.Context { return ctx },
	}
	if _, err := fmt.Fprintf(out, "Open this link to use the app. It works until you stop quest with Ctrl+C.\n\n  http://127.0.0.1:%d/open?token=%s\n\n", port, token); err != nil {
		return errors.Join(err, listener.Close())
	}

	stopped := make(chan error, 1)
	go func() { stopped <- server.Serve(listener) }()
	select {
	case err := <-stopped:
		return err
	case <-ctx.Done():
		// Let requests finish, but don't wait for connections that a browser opened and never used.
		deadline, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		if err := server.Shutdown(deadline); !errors.Is(err, context.DeadlineExceeded) {
			return err
		}
		return server.Close()
	}
}

type server struct {
	library *library.Library
	app     fs.FS
	hosts   []string
	cookie  string
	token   string
}

func newHandler(lib *library.Library, app fs.FS, port int, token string) http.Handler {
	s := &server{
		library: lib,
		app:     app,
		hosts:   []string{fmt.Sprintf("127.0.0.1:%d", port), fmt.Sprintf("localhost:%d", port)},
		// Browsers share cookies between ports, so the name keeps two running copies apart.
		cookie: fmt.Sprintf("quest_%d", port),
		token:  token,
	}
	api := http.NewServeMux()
	api.HandleFunc("GET /api/library", s.getLibrary)
	api.HandleFunc("GET /api/graphs/{graph}", serveGraph(s, loadGraph))
	api.HandleFunc("GET /api/graphs/{graph}/guides/{guide}", serveGraph(s, loadGuide))
	api.HandleFunc("GET /api/graphs/{graph}/questions", serveGraph(s, loadQuestions))
	api.HandleFunc("GET /api/graphs/{graph}/quizzes/{quiz}", serveGraph(s, loadQuiz))
	api.HandleFunc("GET /api/graphs/{graph}/curriculums/{curriculum}", serveGraph(s, loadCurriculum))
	api.HandleFunc("GET /api/graphs/{graph}/images/{path...}", s.getImage)
	api.HandleFunc("GET /api/graphs/{graph}/materials/{path...}", s.getMaterial)
	api.HandleFunc("GET /api/graphs/{graph}/changes", s.watchGraph)
	api.HandleFunc("GET /api/graphs/{graph}/progress", serveGraph(s, loadProgress))
	api.HandleFunc("POST /api/graphs/{graph}/progress/practice", saveProgress(s, savePracticeAttempt))
	api.HandleFunc("POST /api/graphs/{graph}/progress/quizzes", saveProgress(s, saveQuizAttempt))
	api.HandleFunc("POST /api/graphs/{graph}/progress/curriculums", saveProgress(s, saveCurriculumCheck))
	api.HandleFunc("GET /api/graphs/{graph}/manifest", serveGraph(s, loadManifest))
	api.HandleFunc("GET /api/graphs/{graph}/problems", serveGraph(s, loadProblems))
	api.HandleFunc("GET /api/graphs/{graph}/stats", serveGraph(s, loadStats))
	api.HandleFunc("GET /api/graphs/{graph}/folders", serveGraph(s, loadFolders))
	api.HandleFunc("GET /api/graphs/{graph}/quizzes", serveGraph(s, loadQuizList))
	api.HandleFunc("GET /api/graphs/{graph}/curriculums", serveGraph(s, loadCurriculumList))
	api.HandleFunc("GET /api/graphs/{graph}/guides/{guide}/learning-path", serveGraph(s, loadLearningPath))
	api.HandleFunc("GET /api/graphs/{graph}/guides/{guide}/rename", serveGraph(s, previewGuideRename))
	api.HandleFunc("GET /api/graphs/{graph}/guides/{guide}/delete", serveGraph(s, previewGuideDelete))
	api.HandleFunc("PUT /api/graphs/{graph}/manifest", editGraph(s, saveSettings))
	api.HandleFunc("POST /api/graphs/{graph}/guides", editGraph(s, createGuide))
	api.HandleFunc("PUT /api/graphs/{graph}/guides/{guide}", editGraph(s, saveGuide))
	api.HandleFunc("POST /api/graphs/{graph}/guides/{guide}/move", editGraph(s, moveGuide))
	api.HandleFunc("POST /api/graphs/{graph}/guides/{guide}/rename", editGraph(s, renameGuide))
	api.HandleFunc("POST /api/graphs/{graph}/guides/{guide}/delete", editGraph(s, deleteGuide))
	api.HandleFunc("POST /api/graphs/{graph}/questions", editGraph(s, createQuestion))
	api.HandleFunc("PUT /api/graphs/{graph}/questions/{question}", editGraph(s, saveQuestion))
	api.HandleFunc("POST /api/graphs/{graph}/questions/{question}/delete", editGraph(s, deleteQuestion))
	api.HandleFunc("POST /api/graphs/{graph}/curriculums", editGraph(s, createCurriculum))
	api.HandleFunc("PUT /api/graphs/{graph}/curriculums/{curriculum}", editGraph(s, saveCurriculum))
	api.HandleFunc("POST /api/graphs/{graph}/curriculums/{curriculum}/move", editGraph(s, moveCurriculum))
	api.HandleFunc("POST /api/graphs/{graph}/curriculums/{curriculum}/rename", editGraph(s, renameCurriculum))
	api.HandleFunc("POST /api/graphs/{graph}/curriculums/{curriculum}/duplicate", editGraph(s, duplicateCurriculum))
	api.HandleFunc("POST /api/graphs/{graph}/curriculums/{curriculum}/delete", editGraph(s, deleteCurriculum))
	api.HandleFunc("POST /api/graphs/{graph}/curriculums/{curriculum}/reset", editGraph(s, resetCurriculum))
	api.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusNotFound, "not found")
	})

	mux := http.NewServeMux()
	mux.HandleFunc("GET /open", s.open)
	mux.Handle("/api/", s.requireToken(api))
	mux.HandleFunc("GET /graphs/", s.servePage)
	mux.HandleFunc("GET /studio/", s.servePage)
	mux.HandleFunc("/", s.serveApp)
	return s.checkSource(mux)
}

// checkSource refuses requests that came through another site's address or from its pages.
func (s *server) checkSource(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", contentSecurityPolicy)
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Cache-Control", "no-store")

		// Another site can point its own domain at 127.0.0.1, but the browser still sends that domain as the host.
		if r.Host != s.hosts[0] && r.Host != s.hosts[1] {
			http.Error(w, "quest doesn't answer to this address", http.StatusForbidden)
			return
		}
		origins := r.Header.Values("Origin")
		reading := r.Method == http.MethodGet || r.Method == http.MethodHead
		// Browsers can leave the origin out only when reading.
		trusted := len(origins) == 0 && reading || len(origins) == 1 && origins[0] == "http://"+r.Host
		if !trusted {
			http.Error(w, "quest doesn't answer other sites", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *server) isToken(value string) bool {
	return subtle.ConstantTimeCompare([]byte(value), []byte(s.token)) == 1
}

// open swaps the token in the printed link for a cookie, which keeps it out of the address bar and away from scripts.
func (s *server) open(w http.ResponseWriter, r *http.Request) {
	if !s.isToken(r.URL.Query().Get("token")) {
		http.Error(w, "This link is out of date. Open the newest one that quest serve printed.", http.StatusForbidden)
		return
	}
	http.SetCookie(w, &http.Cookie{Name: s.cookie, Value: s.token, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
	http.Redirect(w, r, "/", http.StatusSeeOther)
}

func (s *server) requireToken(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie(s.cookie)
		if err != nil || !s.isToken(cookie.Value) {
			writeError(w, http.StatusUnauthorized, "Open the newest link that quest serve printed.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// serveApp needs no token, because the app's own files hold nothing private.
func (s *server) serveApp(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	http.FileServerFS(s.app).ServeHTTP(w, r)
}

// servePage answers for every address of a graph with the app's only page, which works out what to show.
func (s *server) servePage(w http.ResponseWriter, _ *http.Request) {
	page, err := fs.ReadFile(s.app, "index.html")
	if err != nil {
		http.Error(w, "the app's page is missing", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write(page) // fails only if the browser has gone
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value) // fails only if the browser has gone
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
