-include .env
export

.PHONY: run seed build test test-race test-integration lint db-up db-down

run:
	go run ./cmd/api

seed:
	go run ./cmd/seed

build:
	CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o bin/api ./cmd/api

test:
	go test ./...

test-race:
	go test -race ./...

test-integration:
	go test -p 1 -tags=integration ./...

lint:
	@test -z "$$(gofmt -l .)" || { gofmt -l .; exit 1; }
	go vet ./...
	go vet -tags=integration ./...

db-up:
	docker compose up -d db

db-down:
	docker compose down
