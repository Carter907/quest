package webserver

import (
	"errors"
	"fmt"
	"net/http"
	"os"

	"github.com/Carter907/quest/packages/qst-core/notes"
	"github.com/Carter907/quest/packages/qst-core/plans"
	"github.com/Carter907/quest/packages/qst-core/revision"
)

// noteFolder answers requests about one folder of notes, which holds learners or a library's teaching styles.
type noteFolder struct {
	// kind is what a note is called in messages.
	kind string
	// perm is for creating the folder when its first note is saved.
	perm os.FileMode
	find func() (string, error)
}

func (f noteFolder) addRoutes(api *http.ServeMux, path string) {
	api.HandleFunc("GET "+path, f.list)
	api.HandleFunc("POST "+path, f.create)
	api.HandleFunc("GET "+path+"/{note}", f.read)
	api.HandleFunc("PUT "+path+"/{note}", f.save)
	api.HandleFunc("POST "+path+"/{note}/delete", f.delete)
}

// writeError answers with a status that says why, or with other for any other reason.
func (f noteFolder) writeError(w http.ResponseWriter, err error, other int) {
	switch {
	case errors.Is(err, revision.ErrChanged):
		writeError(w, http.StatusConflict, err.Error())
	case errors.Is(err, notes.ErrNotFound):
		writeError(w, http.StatusNotFound, err.Error())
	case errors.Is(err, notes.ErrExists):
		writeError(w, http.StatusBadRequest, fmt.Sprintf("There's already a %s with that name. Choose another.", f.kind))
	default:
		writeError(w, other, err.Error())
	}
}

func (f noteFolder) list(w http.ResponseWriter, _ *http.Request) {
	dir, err := f.find()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	list, err := notes.List(dir)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func (f noteFolder) read(w http.ResponseWriter, r *http.Request) {
	dir, err := f.find()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	note, err := notes.Read(dir, f.kind, r.PathValue("note"))
	if err != nil {
		f.writeError(w, err, http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, note)
}

// These match apps/local/frontend/src/api.ts.
type createNoteRequest struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Text        string `json:"text"`
}

type saveNoteRequest struct {
	Description  string `json:"description"`
	Text         string `json:"text"`
	BaseRevision string `json:"base_revision"`
}

type deleteNoteRequest struct {
	BaseRevision string `json:"base_revision"`
}

func (f noteFolder) create(w http.ResponseWriter, r *http.Request) {
	var in createNoteRequest
	if !readBody(w, r, maxEditBytes, &in) {
		return
	}
	f.write(w, notes.Input{Name: in.Name, Description: in.Description, Text: in.Text})
}

func (f noteFolder) save(w http.ResponseWriter, r *http.Request) {
	var in saveNoteRequest
	if !readBody(w, r, maxEditBytes, &in) {
		return
	}
	// Without a revision, this would create a note.
	if err := need("base_revision", in.BaseRevision); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	f.write(w, notes.Input{Name: r.PathValue("note"), Description: in.Description, Text: in.Text, BaseRevision: in.BaseRevision})
}

func (f noteFolder) write(w http.ResponseWriter, input notes.Input) {
	dir, err := f.find()
	if err == nil {
		err = os.MkdirAll(dir, f.perm)
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	note, err := notes.Save(dir, f.kind, input)
	if err != nil {
		f.writeError(w, err, http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, note)
}

func (f noteFolder) delete(w http.ResponseWriter, r *http.Request) {
	var in deleteNoteRequest
	if !readBody(w, r, maxEditBytes, &in) {
		return
	}
	dir, err := f.find()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if err := notes.Delete(dir, f.kind, r.PathValue("note"), in.BaseRevision); err != nil {
		f.writeError(w, err, http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, struct{}{})
}

// styleUsesDTO matches apps/local/frontend/src/api.ts.
type styleUsesDTO struct {
	// Graphs are the graphs with a plan that names the style.
	Graphs []string `json:"graphs"`
	// Unread are the graphs with a plan that can't be read, which may use it too.
	Unread []string `json:"unread"`
}

func (l *openLibrary) getStyleUses(w http.ResponseWriter, r *http.Request) {
	names, err := l.library.GraphNames()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	out := styleUsesDTO{Graphs: []string{}, Unread: []string{}}
	for _, name := range names {
		uses, err := l.usesStyle(name, r.PathValue("note"))
		if uses {
			out.Graphs = append(out.Graphs, name)
		} else if err != nil {
			out.Unread = append(out.Unread, name)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

// usesStyle reports whether one of a graph's plans names the style. If none does, it returns an error if a plan can't be
// read.
func (l *openLibrary) usesStyle(graphName string, style string) (bool, error) {
	dir, err := l.library.PlansDir(graphName)
	if err != nil {
		return false, err
	}
	list, err := plans.List(dir)
	if err != nil {
		return false, err
	}
	var problem error
	for _, plan := range list {
		if plan.Problem != "" {
			problem = errors.New(plan.Problem)
		} else if plan.Style == style {
			return true, nil
		}
	}
	return false, problem
}
