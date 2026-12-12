# **development**

## **local**

needs go 1.26 and docker.

```bash
cp .env.example .env
make db-up                # postgres on localhost:5433
make run                  # api on localhost:8080
make seed                 # ten sample users, safe to run twice
```

-   the `Makefile` loads `.env`, so every target sees the same configuration as the api
-   the database container creates `users` for the api and `users_test` for the integration tests, on a fresh volume

## **docker**

```bash
docker compose up --build -d                       # api and postgres
docker compose run --rm --entrypoint /seed api     # seed from the same image
docker compose down -v                             # stop and drop the data
```

-   the build stage cross-compiles on the host platform, so multi-arch builds need no emulation
-   go modules and the build cache live in buildkit cache mounts: a code change recompiles only what changed, a docs change rebuilds nothing
-   the final image is `distroless/static:nonroot` with two static binaries, `/api` and `/seed`, at around 30mb

## **make targets**

| target                  | does                                                 |
|-------------------------|------------------------------------------------------|
| `make run`              | runs the api                                         |
| `make seed`             | inserts the sample users                             |
| `make build`            | static binary in `bin/api`                           |
| `make test`             | unit tests, no external dependencies                 |
| `make test-race`        | same, with the race detector                         |
| `make test-integration` | repository and the full http flow against postgres   |
| `make lint`             | `gofmt` and `go vet`, with and without the integration tag |
| `make db-up`, `make db-down` | start the database, stop the compose stack      |

## **testing**

-   unit tests drive the handlers through the real mux, with an in-memory repository that keeps the same optimistic-locking rules as postgres
-   integration tests sit behind the `integration` build tag and skip without `TEST_DATABASE_URL`
-   `dbtest.New` migrates and truncates the `users` table, so `TEST_DATABASE_URL` must point at `users_test`, never at the dev database. the init script creates it only on a fresh volume: after `docker compose down -v`, or create it by hand
-   packages share that database, so integration tests run with `-p 1`

## **ci**

github actions, on pushes to `main` and on pull requests. a newer push cancels the run in progress.

| job           | does                                                              |
|---------------|-------------------------------------------------------------------|
| `lint`        | `make lint`                                                       |
| `test`        | `make test-race`                                                  |
| `integration` | `make test-integration` against a `postgres:16` service           |
| `docker`      | builds the image with buildx, layers cached in the actions cache  |

-   the jobs run in parallel; `setup-go` caches modules and build output keyed on `go.sum`
