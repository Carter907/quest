// Package frontend holds the built browser app, so that quest is a single file that runs from any folder.
package frontend

import (
	"embed"
	"io/fs"
)

// The empty dist/.keep lets quest build before the app has been. Vite copies it back from public/ when it empties dist.
//
//go:embed all:dist
var dist embed.FS

// Files returns the built app. It has no index.html if quest was built without it.
func Files() fs.FS {
	files, err := fs.Sub(dist, "dist")
	if err != nil {
		panic(err) // only for an invalid path
	}
	return files
}
