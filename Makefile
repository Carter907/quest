WAILS_FLAGS ?=
GO_STUDIO_TAGS ?= webkit2_41

.PHONY: check test test-ts test-go test-go-core test-go-studio build build-ts build-cli build-local build-quest \
	ensure-dist sync-brand check-brand studio-dev studio-linux studio-win studio-win-nsis studio-icon studio-bindings \
	viewer-dev local-dev site-dev site-preview site-deploy

check: check-brand
	pnpm check
	go vet ./packages/... ./apps/web-cli/... ./apps/local/...
	$(MAKE) ensure-dist
	go vet -tags $(GO_STUDIO_TAGS) ./apps/studio/...

test: test-ts test-go

test-ts:
	pnpm test

test-go-core:
	go test -count=1 ./packages/... ./apps/web-cli/... ./apps/local/...

test-go-studio: ensure-dist
	go test -tags $(GO_STUDIO_TAGS) -count=1 ./apps/studio/...

test-go: test-go-core test-go-studio

build: build-ts build-cli build-quest

build-ts:
	pnpm build

build-cli:
	go build -o apps/web-cli/bin/qst-web ./apps/web-cli/cmd/qst-web

# quest with its browser app, and none of the other frontends
build-local:
	pnpm --filter @qst/local build
	$(MAKE) build-quest

build-quest:
	go build -o apps/local/bin/quest ./apps/local/cmd/quest

# Ensure apps/studio/frontend/dist is non-empty so go:embed succeeds during Wails bindings generation
# and studio Go tests (Vite cleans dist before emitting production assets).
ensure-dist:
	@mkdir -p apps/studio/frontend/dist
	@if [ -z "$$(ls -A apps/studio/frontend/dist)" ]; then touch apps/studio/frontend/dist/.keep; fi

studio-bindings: ensure-dist
	cd apps/studio && wails generate module

studio-dev: ensure-dist
	cd apps/studio && wails dev $(WAILS_FLAGS)

studio-linux: ensure-dist
	cd apps/studio && CGO_ENABLED=1 wails build $(WAILS_FLAGS)

studio-win: ensure-dist
	cd apps/studio && CGO_ENABLED=1 CC=x86_64-w64-mingw32-gcc wails build -platform windows/amd64 $(WAILS_FLAGS)

studio-win-nsis: ensure-dist
	cd apps/studio && CGO_ENABLED=1 CC=x86_64-w64-mingw32-gcc wails build -platform windows/amd64 -nsis $(WAILS_FLAGS)

sync-brand:
	./scripts/sync-brand-assets.sh

check-brand:
	./scripts/sync-brand-assets.sh --check

studio-icon: sync-brand
	cd apps/studio && python3 -c "import gi; gi.require_version('GdkPixbuf', '2.0'); from gi.repository import GdkPixbuf; GdkPixbuf.Pixbuf.new_from_file_at_size('build/appicon.svg', 1024, 1024).savev('build/appicon.png', 'png', [], [])"
	rm -f apps/studio/build/windows/icon.ico

viewer-dev:
	pnpm dev:viewer

local-dev:
	pnpm dev:local

site-dev:
	pnpm dev:site

site-preview:
	pnpm --filter @qst/site preview:worker

site-deploy:
	pnpm deploy:site
