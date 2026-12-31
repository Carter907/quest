.PHONY: check test test-ts test-go build build-ts build-cli build-local build-quest sync-brand check-brand \
	sync-segments check-segments \
	viewer-dev local-dev site-dev site-preview site-deploy

check: check-brand check-segments
	pnpm check
	go vet ./packages/... ./apps/web-cli/... ./apps/local/...

test: test-ts test-go

test-ts:
	pnpm test

test-go:
	go test -count=1 ./packages/... ./apps/web-cli/... ./apps/local/...

build: build-ts build-cli build-quest

build-ts:
	pnpm build

build-cli:
	go build -o apps/web-cli/bin/qst-web ./apps/web-cli/cmd/qst-web

# quest with the browser app and web viewer that are built into it
build-local:
	pnpm --filter @qst/local build
	pnpm --filter @qst/web-viewer build:export
	$(MAKE) build-quest

build-quest:
	go build -o apps/local/bin/quest ./apps/local/cmd/quest

sync-brand:
	./scripts/sync-brand-assets.sh

check-brand:
	./scripts/sync-brand-assets.sh --check

sync-segments:
	./scripts/sync-segments.sh

check-segments:
	./scripts/sync-segments.sh --check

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
