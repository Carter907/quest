WAILS_FLAGS ?=

.PHONY: ensure-dist icon dev linux win win-nsis

# Ensure frontend/dist is non-empty so go:embed succeeds during Wails bindings generation
# (Vite cleans frontend/dist before emitting production assets).
ensure-dist:
	@mkdir -p frontend/dist
	@if [ -z "$$(ls -A frontend/dist)" ]; then touch frontend/dist/.keep; fi

dev: ensure-dist
	wails dev $(WAILS_FLAGS)

linux: ensure-dist
	CGO_ENABLED=1 wails build $(WAILS_FLAGS)

win: ensure-dist
	CGO_ENABLED=1 CC=x86_64-w64-mingw32-gcc wails build -platform windows/amd64 $(WAILS_FLAGS)

win-nsis: ensure-dist
	CGO_ENABLED=1 CC=x86_64-w64-mingw32-gcc wails build -platform windows/amd64 -nsis $(WAILS_FLAGS)

icon:
	python3 -c "import gi; gi.require_version('GdkPixbuf', '2.0'); from gi.repository import GdkPixbuf; GdkPixbuf.Pixbuf.new_from_file_at_size('build/appicon.svg', 1024, 1024).savev('build/appicon.png', 'png', [], [])"
	rm -f build/windows/icon.ico
