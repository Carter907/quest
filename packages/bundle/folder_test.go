package bundle

import (
	"bytes"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
)

func filesIn(t *testing.T, dir string) map[string]string {
	t.Helper()
	files := make(map[string]string)
	err := fs.WalkDir(os.DirFS(dir), ".", func(name string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			files[name+"/"] = ""
			return nil
		}
		data, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(name)))
		files[name] = string(data)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return files
}

func compileSample(t *testing.T) *CompiledBundle {
	t.Helper()
	compiled, err := Compile(createSampleWorkspace(t), CompileOptions{})
	if err != nil {
		t.Fatal(err)
	}
	return compiled
}

func TestUpdateFolder(t *testing.T) {
	compiled := compileSample(t)
	dir := filepath.Join(t.TempDir(), "new", "site")
	viewer := exportViewer()
	viewer["assets/old/font.woff2"] = &fstest.MapFile{Data: []byte("font")}
	if err := compiled.UpdateFolder(dir, SiteOptions{Viewer: viewer}); err != nil {
		t.Fatal(err)
	}

	// It has the same files as the ZIP, and its record.
	var archive bytes.Buffer
	if err := compiled.WriteZip(&archive, SiteOptions{Viewer: viewer}); err != nil {
		t.Fatal(err)
	}
	want := unzip(t, archive.Bytes())
	got := filesIn(t, dir)
	for name, content := range want {
		if data, ok := got[name]; !ok || data != content {
			t.Errorf("%s differs between the folder and the ZIP", name)
		}
	}
	for name := range got {
		if _, ok := want[name]; !ok && !strings.HasSuffix(name, "/") && name != siteRecordName {
			t.Errorf("%s isn't in the ZIP", name)
		}
	}

	// An update removes what the website no longer has, with the folders that leaves empty, and nothing else.
	writeFile(t, filepath.Join(dir, "CNAME"), "example.org")
	writeFile(t, filepath.Join(dir, "assets", "mine.png"), "mine")
	delete(viewer, "assets/old/font.woff2")
	delete(viewer, "assets/app.js")
	viewer["assets/App.js"] = &fstest.MapFile{Data: []byte("renamed")} // only the case differs
	if err := compiled.UpdateFolder(dir, SiteOptions{Viewer: viewer}); err != nil {
		t.Fatal(err)
	}
	got = filesIn(t, dir)
	for _, gone := range []string{"assets/old/", "assets/old/font.woff2", "assets/app.js"} {
		if _, ok := got[gone]; ok {
			t.Errorf("%s is still there", gone)
		}
	}
	for name, content := range map[string]string{"CNAME": "example.org", "assets/mine.png": "mine", "assets/App.js": "renamed"} {
		if got[name] != content {
			t.Errorf("%s = %q, want %q", name, got[name], content)
		}
	}
	if record := got[siteRecordName]; strings.Contains(record, "font.woff2") || strings.Contains(record, "mine.png") {
		t.Errorf("the record lists files that aren't quest's: %s", record)
	}
}

// TestUpdateAfterFailure checks that a failed update forgets no file, so that the next one can still remove it.
func TestUpdateAfterFailure(t *testing.T) {
	compiled := compileSample(t)
	dir := t.TempDir()
	viewer := exportViewer()
	if err := compiled.UpdateFolder(dir, SiteOptions{Viewer: viewer}); err != nil {
		t.Fatal(err)
	}
	// A folder can't be replaced with a file, so this update stops halfway.
	writeFile(t, filepath.Join(dir, "assets", "z.js", "mine.txt"), "mine")
	viewer["assets/new.js"] = &fstest.MapFile{Data: []byte("new")}
	viewer["assets/z.js"] = &fstest.MapFile{Data: []byte("z")}
	if err := compiled.UpdateFolder(dir, SiteOptions{Viewer: viewer}); err == nil {
		t.Fatal("replaced a folder with a file")
	}
	if !strings.Contains(filesIn(t, dir)[siteRecordName], "assets/new.js") {
		t.Fatal("the failed update recorded nothing")
	}
	if err := compiled.UpdateFolder(dir, SiteOptions{Viewer: exportViewer()}); err != nil {
		t.Fatal(err)
	}
	got := filesIn(t, dir)
	if _, ok := got["assets/new.js"]; ok || got["assets/z.js/mine.txt"] != "mine" {
		t.Errorf("files = %v", got)
	}
}

func TestUpdateFolderRefuses(t *testing.T) {
	compiled := compileSample(t)
	for name, tt := range map[string]struct {
		files map[string]string
		want  string
	}{
		"someone's folder":  {map[string]string{"notes.txt": "mine"}, "has files that quest didn't make"},
		"a qst build":       {map[string]string{"index.html": "old", ".qst-build.json": `{"files": ["index.html"]}`}, "has files that quest didn't make"},
		"a damaged record":  {map[string]string{"index.html": "old", siteRecordName: "{"}, "is damaged"},
		"a file in the way": {map[string]string{"assets/app.js": "mine", siteRecordName: `{"files": []}`}, "is in the way"},
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			for file, content := range tt.files {
				writeFile(t, filepath.Join(dir, filepath.FromSlash(file)), content)
			}
			before := filesIn(t, dir)
			err := compiled.UpdateFolder(dir, SiteOptions{Viewer: exportViewer()})
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Errorf("error = %v, want %q", err, tt.want)
			}
			after := filesIn(t, dir)
			if len(after) != len(before) {
				t.Errorf("files = %v, want %v", after, before)
			}
			for file, content := range before {
				if after[file] != content {
					t.Errorf("changed %s", file)
				}
			}
		})
	}

	// A record can't reach files outside the folder.
	parent := t.TempDir()
	writeFile(t, filepath.Join(parent, "outside.txt"), "mine")
	writeFile(t, filepath.Join(parent, "site", siteRecordName), `{"files": ["../outside.txt"]}`)
	if err := compiled.UpdateFolder(filepath.Join(parent, "site"), SiteOptions{Viewer: exportViewer()}); err == nil {
		t.Error("accepted a record that leaves the folder")
	}
	if filesIn(t, parent)["outside.txt"] != "mine" {
		t.Error("removed a file outside the folder")
	}

	// A wrong viewer makes no folder.
	missing := filepath.Join(parent, "missing")
	if err := compiled.UpdateFolder(missing, SiteOptions{Viewer: fstest.MapFS{}}); err == nil {
		t.Error("accepted a viewer without a page")
	}
	if _, err := os.Stat(missing); err == nil {
		t.Error("made a folder without a website")
	}
}
