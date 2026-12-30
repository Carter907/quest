package webserver

import (
	"bytes"
	"fmt"
	"mime"
	"net/http"
	"path/filepath"
	"slices"
	"strconv"

	"github.com/Carter907/quest/packages/bundle"
	"github.com/Carter907/quest/packages/qst-core/workspace"
)

// shareDTO is what the user sees before downloading a graph as a website. It matches apps/local/frontend/src/api.ts.
type shareDTO struct {
	FileName string `json:"file_name"`
	// Errors stop the download. The other fields are empty if there are any.
	Errors    []string           `json:"errors"`
	Warnings  []string           `json:"warnings"`
	Materials []shareMaterialDTO `json:"materials"`
}

type shareMaterialDTO struct {
	Path  string `json:"path"`
	Title string `json:"title"`
	Size  int64  `json:"size"`
}

func loadShare(dir string, _ *http.Request) (*shareDTO, error) {
	out := &shareDTO{FileName: siteFileName(dir), Errors: []string{}, Warnings: []string{}, Materials: []shareMaterialDTO{}}
	problems, err := workspace.Check(dir)
	if err != nil {
		return nil, err
	}
	for _, issue := range problems.Issues {
		if issue.Severity == "error" {
			out.Errors = append(out.Errors, issue.Message)
		} else {
			out.Warnings = append(out.Warnings, issue.Message)
		}
	}
	if len(out.Errors) > 0 {
		out.Warnings = []string{}
		return out, nil
	}
	compiled, err := bundle.Compile(dir, bundle.CompileOptions{IncludeMaterial: func(string) bool { return false }})
	if err != nil {
		return nil, err
	}
	out.Warnings = append(out.Warnings, compiled.Warnings...)
	for _, m := range compiled.Materials {
		out.Materials = append(out.Materials, shareMaterialDTO{Path: m.Path, Title: m.Title, Size: m.Size})
	}
	return out, nil
}

func siteFileName(dir string) string {
	return filepath.Base(dir) + "-site.zip"
}

type downloadSiteRequest struct {
	// Materials are the paths of the course files to include.
	Materials   []string `json:"materials"`
	AllowSearch bool     `json:"allow_search"`
}

// downloadSite answers with the graph as a website, in a ZIP.
func (l *openLibrary) downloadSite(w http.ResponseWriter, r *http.Request) {
	dir, err := l.library.GraphDir(r.PathValue("graph"))
	if err != nil {
		writeError(w, http.StatusNotFound, err.Error())
		return
	}
	var in downloadSiteRequest
	if !readBody(w, r, maxEditBytes, &in) {
		return
	}
	// The graph may have changed since the page showed its problems.
	problems, err := workspace.Check(dir)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if problems.ErrorCount > 0 {
		writeError(w, http.StatusConflict, "The graph has errors now. Fix them, then share it again.")
		return
	}
	compiled, err := bundle.Compile(dir, bundle.CompileOptions{
		IncludeMaterial: func(path string) bool { return slices.Contains(in.Materials, path) },
	})
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	for _, path := range in.Materials {
		if !slices.ContainsFunc(compiled.Materials, func(m bundle.Material) bool { return m.Path == path }) {
			writeError(w, http.StatusConflict, fmt.Sprintf("The course file %s can't be found now. Close this and share again.", path))
			return
		}
	}

	// Finish the ZIP before answering, so that a failure is never saved as a broken download.
	var site bytes.Buffer
	if err := compiled.WriteZip(&site, bundle.SiteOptions{Viewer: l.viewer, AllowSearch: in.AllowSearch}); err != nil {
		writeError(w, http.StatusInternalServerError, "can't make the website: "+err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": siteFileName(dir)}))
	w.Header().Set("Content-Length", strconv.Itoa(site.Len()))
	_, _ = w.Write(site.Bytes()) // fails only if the browser has gone
}
