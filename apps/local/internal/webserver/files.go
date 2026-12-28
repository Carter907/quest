package webserver

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
)

// imageTypes are the images that Studio shows and that can be published. The types are fixed here because
// mime.TypeByExtension depends on the computer.
var imageTypes = map[string]string{
	".avif": "image/avif",
	".gif":  "image/gif",
	".jpeg": "image/jpeg",
	".jpg":  "image/jpeg",
	".png":  "image/png",
	".svg":  "image/svg+xml",
	".webp": "image/webp",
}

// materialTypes are the course files that curriculum.ValidateMaterialPath allows.
var materialTypes = map[string]string{
	".htm":  "text/html; charset=utf-8",
	".html": "text/html; charset=utf-8",
	".jpeg": "image/jpeg",
	".jpg":  "image/jpeg",
	".md":   "text/plain; charset=utf-8",
	".pdf":  "application/pdf",
	".png":  "image/png",
	".svg":  "image/svg+xml",
	".txt":  "text/plain; charset=utf-8",
}

// filePolicy stops scripts in a graph's own SVG and HTML files, which could otherwise use the API as the app does.
const filePolicy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-ancestors 'none'; sandbox"

// pdfPolicy lets the browser's PDF viewer open, which the other policies would block. A PDF can't run scripts as the app.
const pdfPolicy = "frame-ancestors 'none'"

func (l *openLibrary) getImage(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("path")
	dir, err := l.library.GraphDir(r.PathValue("graph"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	serveFile(w, r, dir, name, imageTypes[strings.ToLower(path.Ext(name))])
}

func (l *openLibrary) getMaterial(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("path")
	dir, err := l.library.GraphDir(r.PathValue("graph"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	if _, err := curriculum.ValidateMaterialPath(dir, name); err != nil {
		http.NotFound(w, r)
		return
	}
	serveFile(w, r, dir, name, materialTypes[strings.ToLower(path.Ext(name))])
}

// serveFile sends a file from a graph's folder. An empty content type means the file isn't allowed.
func serveFile(w http.ResponseWriter, r *http.Request, dir string, name string, contentType string) {
	local := filepath.FromSlash(name)
	if contentType == "" || !filepath.IsLocal(local) {
		http.NotFound(w, r)
		return
	}
	// os.Root refuses any path or link that leads outside the graph.
	root, err := os.OpenRoot(dir)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer func() { _ = root.Close() }()
	// Check the kind of file before opening it, because opening a named pipe would wait forever.
	info, err := root.Stat(local)
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	file, err := root.Open(local)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer func() { _ = file.Close() }()

	w.Header().Set("Content-Type", contentType)
	policy := filePolicy
	if contentType == "application/pdf" {
		policy = pdfPolicy
	}
	w.Header().Set("Content-Security-Policy", policy)
	http.ServeContent(w, r, info.Name(), info.ModTime(), file)
}
