// Package media serves image files from the open workspace to the Studio webview.
package media

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
)

// URLPrefix is the asset server path under which workspace images are served.
// Keep it in sync with WORKSPACE_MEDIA_PREFIX in frontend/src/backend/workspaceMedia.ts.
const URLPrefix = "/workspace-media/"

// imageTypes is the allowlist of servable extensions. Keep it to the image types
// the publish API accepts (ALLOWED_DATA_EXTENSIONS in apps/workers/shared), so an
// image that shows here can also be published. Types are fixed here because
// mime.TypeByExtension depends on the host's registry.
var imageTypes = map[string]string{
	".avif": "image/avif",
	".gif":  "image/gif",
	".jpeg": "image/jpeg",
	".jpg":  "image/jpeg",
	".png":  "image/png",
	".svg":  "image/svg+xml",
	".webp": "image/webp",
}

// An SVG opened as a document could otherwise run scripts in the app's origin.
const contentSecurityPolicy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox"

// Server serves images from one workspace directory at a time.
type Server struct {
	mu   sync.RWMutex
	root string
}

// SetRoot changes the workspace images are served from. An empty root serves nothing.
func (s *Server) SetRoot(dir string) {
	s.mu.Lock()
	s.root = dir
	s.mu.Unlock()
}

func (s *Server) currentRoot() string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.root
}

// Middleware answers URLPrefix requests and passes all others to next. It must
// run ahead of the frontend assets because in `wails dev` Vite can answer
// unknown paths with index.html, so a fallback Handler might never be reached.
func (s *Server) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rel, ok := strings.CutPrefix(r.URL.Path, URLPrefix)
		if !ok {
			next.ServeHTTP(w, r)
			return
		}
		s.serveImage(w, r, rel)
	})
}

func (s *Server) serveImage(w http.ResponseWriter, r *http.Request, rel string) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	// Every refusal is a plain 404 so responses do not reveal what exists on disk.
	contentType, ok := imageTypes[strings.ToLower(path.Ext(rel))]
	name := filepath.FromSlash(rel)
	root := s.currentRoot()
	if !ok || root == "" || !filepath.IsLocal(name) {
		http.NotFound(w, r)
		return
	}

	// os.Root refuses any path or symlink that leads outside the workspace.
	dir, err := os.OpenRoot(root)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer dir.Close()

	// Check the type before opening, since opening a FIFO would block.
	info, err := dir.Stat(name)
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	f, err := dir.Open(name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()

	h := w.Header()
	h.Set("Content-Type", contentType)
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", contentSecurityPolicy)
	h.Set("Cache-Control", "no-store")
	http.ServeContent(w, r, info.Name(), info.ModTime(), f)
}
