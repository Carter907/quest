.PHONY: check test test-ts test-go build build-ts build-local build-quest sync-brand check-brand \
	sync-segments check-segments \
	viewer-dev local-dev site-dev site-preview site-deploy \
	hub-dev hub-preview hub-deploy

check: check-brand check-segments
	pnpm check
	go vet ./packages/... ./apps/local/...

test: test-ts test-go

test-ts:
	pnpm test

test-go:
	go test -count=1 ./packages/... ./apps/local/...

build: build-ts build-quest

build-ts:
	pnpm build

# quest with the browser app and web viewer that are built into it
build-local:
	pnpm --filter @qst/local build
	pnpm --filter @qst/web-viewer build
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

hub-dev:
	pnpm dev:hub

hub-preview:
	pnpm --filter @qst/hub preview:worker

hub-deploy:
	pnpm deploy:hub
