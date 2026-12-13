-include .env
export

.PHONY: run seed build test test-race test-integration lint db-up db-down \
	web-install web-dev web-build web-test web-e2e

run:
	go run ./cmd/api

seed:
	go run ./cmd/seed

build: web-build
	CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o bin/api ./cmd/api

test:
	go test ./...

test-race:
	go test -race ./...

test-integration:
	go test -p 1 -tags=integration ./...

# gofmt gets the module's package dirs, so it never walks web/node_modules.
lint:
	@files=$$(gofmt -l $$(go list -f '{{.Dir}}' ./...)); test -z "$$files" || { echo "$$files"; exit 1; }
	go vet ./...
	go vet -tags=integration ./...

db-up:
	docker compose up -d db

db-down:
	docker compose down

web-install:
	npm --prefix web ci

# A fresh clone installs once; a lockfile change reinstalls.
web/node_modules: web/package.json web/package-lock.json
	npm --prefix web ci
	@touch $@

web-dev: web/node_modules
	API_URL=http://localhost:$${PORT:-8080} npm --prefix web run dev

web-build: web/node_modules
	npm --prefix web run build

web-test: web/node_modules
	npm --prefix web run typecheck
	npm --prefix web run lint
	npm --prefix web test

# Browser tests against a fake api; E2E_BASE_URL=http://localhost:$$PORT runs
# them against a real api serving the embedded build instead.
web-e2e: web/node_modules
	npm --prefix web run e2e
