package devserver

import (
	"encoding/json"
	"fmt"
	"html/template"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"

	"github.com/Carter907/quest/apps/web-cli/internal/bundle"
)

// Options configures the local preview HTTP server.
type Options struct {
	WorkspaceDir string
	ViewerDir    string
}

// Server serves compiled graph data under /data/* and the React viewer shell (or fallback inspector) under /.
type Server struct {
	workspaceDir string
	viewerDir    string

	mu      sync.RWMutex
	current *bundle.CompiledBundle
}

// New creates a new devserver and performs an initial workspace compilation.
func New(opts Options) (*Server, error) {
	s := &Server{
		workspaceDir: opts.WorkspaceDir,
		viewerDir:    opts.ViewerDir,
	}
	if _, err := s.Rebuild(); err != nil {
		return nil, err
	}
	return s, nil
}

// Rebuild recompiles the workspace from disk and atomically swaps the in-memory bundle.
func (s *Server) Rebuild() (*bundle.CompiledBundle, error) {
	compiled, err := bundle.Compile(s.workspaceDir, bundle.CompileOptions{})
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	s.current = compiled
	s.mu.Unlock()
	return compiled, nil
}

// Current returns the currently cached CompiledBundle.
func (s *Server) Current() *bundle.CompiledBundle {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.current
}

// Handler returns the http.Handler implementing edge-router-compatible local preview routing.
func (s *Server) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Allow local Vite dev server during viewer development.
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
			return
		}

		cleanPath := path.Clean("/" + r.URL.Path)
		if strings.Contains(r.URL.Path, "..") || strings.ContainsRune(r.URL.Path, '\x00') {
			http.NotFound(w, r)
			return
		}

		if cleanPath == "/robots.txt" {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			_, _ = w.Write([]byte("User-agent: *\nDisallow: /\n"))
			return
		}

		if cleanPath == "/data" || strings.HasPrefix(cleanPath, "/data/") {
			s.serveData(w, r, strings.TrimPrefix(cleanPath, "/data/"))
			return
		}

		s.serveViewer(w, r, cleanPath)
	})
}

func (s *Server) serveData(w http.ResponseWriter, r *http.Request, relPath string) {
	// Recompile automatically when manifest.json is requested so browser reload picks up edits immediately.
	if relPath == "manifest.json" {
		if _, err := s.Rebuild(); err != nil {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
			return
		}
	}

	compiled := s.Current()
	if compiled == nil {
		http.Error(w, "bundle not loaded", http.StatusInternalServerError)
		return
	}

	file, ok := compiled.Files[relPath]
	if !ok {
		http.NotFound(w, r)
		return
	}

	w.Header().Set("Content-Type", file.ContentType)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("ETag", fmt.Sprintf("%q", compiled.ReleaseHash))
	if r.Method == http.MethodHead {
		w.WriteHeader(http.StatusOK)
		return
	}
	_, _ = w.Write(file.Data)
}

func (s *Server) serveViewer(w http.ResponseWriter, r *http.Request, cleanPath string) {
	if s.viewerDir != "" {
		indexPath := filepath.Join(s.viewerDir, "index.html")
		if _, err := os.Stat(indexPath); err == nil {
			// Serve exact static asset if it exists inside viewerDir.
			rel := strings.TrimPrefix(cleanPath, "/")
			if rel != "" {
				candidate := filepath.Join(s.viewerDir, filepath.FromSlash(rel))
				if relCheck, err := filepath.Rel(s.viewerDir, candidate); err == nil && !strings.HasPrefix(relCheck, "..") {
					if info, statErr := os.Stat(candidate); statErr == nil && !info.IsDir() {
						w.Header().Set("Cache-Control", "no-store")
						http.ServeFile(w, r, candidate)
						return
					}
				}
				// Missing static assets under /assets/ must 404 rather than fall back to index.html.
				if strings.HasPrefix(cleanPath, "/assets/") {
					http.NotFound(w, r)
					return
				}
			}

			w.Header().Set("Cache-Control", "no-store")
			http.ServeFile(w, r, indexPath)
			return
		}
	}

	// Fallback dev inspector page when the React viewer has not been built yet.
	if strings.HasPrefix(cleanPath, "/assets/") {
		http.NotFound(w, r)
		return
	}
	if _, err := s.Rebuild(); err != nil {
		http.Error(w, "Compile error: "+err.Error(), http.StatusInternalServerError)
		return
	}
	compiled := s.Current()
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = fallbackTmpl.Execute(w, compiled)
}

var fallbackTmpl = template.Must(template.New("fallback").Parse(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>{{.Manifest.Graph.Title}} — qst-web dev</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #111318; color: #e5e7eb; margin: 0; padding: 32px; line-height: 1.5; }
    main { max-width: 820px; margin: 0 auto; }
    h1 { margin: 0 0 6px 0; font-size: 22px; }
    .meta { color: #9ca3af; font-size: 13px; margin-bottom: 24px; }
    .notice { background: #1c212b; border: 1px solid #303644; border-radius: 6px; padding: 14px 16px; margin-bottom: 24px; font-size: 13px; color: #cbd5e1; }
    section { margin-bottom: 24px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #9ca3af; border-bottom: 1px solid #262b36; padding-bottom: 6px; }
    ul { list-style: none; padding: 0; margin: 10px 0 0 0; display: grid; gap: 6px; }
    li { background: #171b23; border: 1px solid #262b36; border-radius: 5px; padding: 8px 12px; display: flex; justify-content: space-between; align-items: center; font-size: 13px; }
    a { color: #93c5fd; text-decoration: none; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; }
    a:hover { text-decoration: underline; }
    code { background: #1f2430; padding: 2px 5px; border-radius: 3px; font-size: 12px; }
  </style>
</head>
<body>
  <main>
    <h1>{{.Manifest.Graph.Title}}</h1>
    <div class="meta">
      Release <code>{{.ReleaseHash}}</code> · {{len .Manifest.Graph.Guides}} guides · {{len .Manifest.StandaloneQuizzes}} standalone quizzes · {{len .Files}} files
    </div>
    <div class="notice">
      <strong>qst-web dev data server is running.</strong> No built React viewer directory was found (pass <code>--viewer-dir</code> once <code>apps/web-viewer/</code> is built). Compiled data endpoints are live below.
    </div>

    <section>
      <h2>Core Data Endpoints</h2>
      <ul>
        <li><span>Manifest</span><a href="/data/manifest.json">/data/manifest.json</a></li>
        <li><span>Question Bank</span><a href="/data/items.json">/data/items.json</a></li>
      </ul>
    </section>

    <section>
      <h2>Guides ({{len .Manifest.Graph.Guides}})</h2>
      <ul>
        {{range .Manifest.Graph.Guides}}
        <li><span><strong>{{.ID}}</strong> ({{.Scope}}, {{.LineCount}} lines)</span><a href="/data/{{.DataPath}}">/data/{{.DataPath}}</a></li>
        {{end}}
      </ul>
    </section>

    {{if .Manifest.StandaloneQuizzes}}
    <section>
      <h2>Standalone Quizzes ({{len .Manifest.StandaloneQuizzes}})</h2>
      <ul>
        {{range .Manifest.StandaloneQuizzes}}
        <li><span><strong>{{.Title}}</strong> ({{.ItemCount}} items)</span><a href="/data/{{.DataPath}}">/data/{{.DataPath}}</a></li>
        {{end}}
      </ul>
    </section>
    {{end}}
  </main>
</body>
</html>
`))
