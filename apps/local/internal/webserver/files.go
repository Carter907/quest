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

// materialTypes are the course files that curriculum.ValidateMaterialPath allows. A page can also show any of
// imageTypes from the same folders.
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

// htmlPolicy also lets a page show the pictures beside it. They need the app's cookie, which the browser sends only if
// the page has the app's origin. That is safe because the page still can't run scripts, send forms or load anything else.
const htmlPolicy = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src data:; frame-ancestors 'none'; sandbox allow-same-origin"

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
	ext := strings.ToLower(path.Ext(name))
	contentType := materialTypes[ext]
	if contentType == "" {
		contentType = imageTypes[ext]
	}
	if _, err := curriculum.ValidateMaterialPathWithExts(dir, name, map[string]bool{ext: contentType != ""}); err != nil {
		http.NotFound(w, r)
		return
	}
	serveFile(w, r, dir, name, contentType)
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
	switch contentType {
	case "application/pdf":
		policy = pdfPolicy
	case materialTypes[".html"]:
		policy = htmlPolicy
	}
	w.Header().Set("Content-Security-Policy", policy)
	http.ServeContent(w, r, info.Name(), info.ModTime(), file)
}
