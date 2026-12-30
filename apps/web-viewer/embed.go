// Package webviewer holds the export build of the web viewer, so that quest can make websites from any folder.
package webviewer

import (
	"embed"
	"io/fs"
)

// The empty dist-export/.keep lets quest build before the viewer has been. Vite writes it again on every build.
//
//go:embed all:dist-export
var dist embed.FS

// Files returns the export build. It has no index.html if quest was built without it.
func Files() fs.FS {
	files, err := fs.Sub(dist, "dist-export")
	if err != nil {
		panic(err) // only for an invalid path
	}
	return files
}
