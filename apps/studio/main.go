package main

import (
	"embed"
	"errors"

	"github.com/Carter907/quest/packages/qst-core/revision"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed build/appicon.png
var appIcon []byte

func main() {
	// Create an instance of the app structure
	app := NewApp()

	// Create application with options
	err := wails.Run(&options.App{
		Title:     "qst-studio",
		Width:     1280,
		Height:    820,
		MinWidth:  640,
		MinHeight: 480,
		AssetServer: &assetserver.Options{
			Assets:     assets,
			Middleware: app.media.Middleware,
		},
		BackgroundColour: &options.RGBA{R: 17, G: 18, B: 20, A: 1},
		OnStartup:        app.startup,
		OnBeforeClose:    app.beforeClose,
		OnShutdown:       app.shutdown,
		ErrorFormatter:   formatError,
		Bind: []interface{}{
			app,
		},
		Windows: &windows.Options{
			Theme: windows.Dark,
		},
		Linux: &linux.Options{
			Icon: appIcon,
		},
	})

	if err != nil {
		println("Error:", err.Error())
	}
}

// changedErrorPrefix marks an error the frontend handles by letting the user choose a version. WailsClient looks for it.
const changedErrorPrefix = "[changed] "

// formatError turns a method's error into the text the frontend receives. Wails can't pass it anything but text.
func formatError(err error) any {
	if errors.Is(err, revision.ErrChanged) {
		return changedErrorPrefix + err.Error()
	}
	return err.Error()
}
