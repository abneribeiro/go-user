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

## **frontend**

needs node 22. the source is in `web/`, a vite and svelte 5 app.

```bash
make web-dev              # ui on localhost:5173, api calls proxied to $PORT
make web-build            # writes internal/web/dist, embedded on the next go build
make web-test             # typecheck, eslint and vitest
make web-e2e              # playwright, desktop and mobile, against a fake api
```

-   `make run` must be up for `make web-dev`: vite proxies `/v1`, `/healthz`, `/readyz`, `/docs`, `/swagger` and `/openapi.yaml`, so the browser sees one origin, as it does in production
-   `internal/web/dist` is gitignored except for `.gitkeep`, which `go:embed` needs to compile on a clean checkout. without a build, `/` serves a page that says to run `make web-build`
-   `make web-e2e` starts vite and fakes the api in the browser (`web/e2e/fake-api.ts`, same contract: etags, `412`, `409`), so it needs no database. `make build && ./bin/api`, then `E2E_BASE_URL=http://localhost:$PORT make web-e2e` runs the same flows against postgres, the embedded build and its csp. playwright needs a browser once: `npx --prefix web playwright install chromium --only-shell`
-   `make build` runs `make web-build` first; `make test` and `make lint` are go-only and need no node
-   `web/go.mod` declares an empty module on purpose: it keeps `go test ./...` and `go vet ./...` out of `web/node_modules`, where some npm packages ship `.go` files

## **docker**

```bash
docker compose up --build -d                       # api and postgres
docker compose run --rm --entrypoint /seed api     # seed from the same image
docker compose down -v                             # stop and drop the data
```

-   the build stage cross-compiles on the host platform, so multi-arch builds need no emulation
-   a `node:22-alpine` stage builds the frontend, also on the host platform, and its `internal/web/dist` is copied into the go stage before `go build`
-   go modules and the build cache live in buildkit cache mounts: a code change recompiles only what changed, a docs change rebuilds nothing
-   the final image is `distroless/static:nonroot` with two static binaries, `/api` and `/seed`, at around 30mb

## **make targets**

| target                  | does                                                 |
|-------------------------|------------------------------------------------------|
| `make run`              | runs the api                                         |
| `make seed`             | inserts the sample users                             |
| `make build`            | frontend build, then the static binary in `bin/api`  |
| `make test`             | unit tests, no external dependencies                 |
| `make test-race`        | same, with the race detector                         |
| `make test-integration` | repository and the full http flow against postgres   |
| `make lint`             | `gofmt` and `go vet`, with and without the integration tag |
| `make db-up`, `make db-down` | start the database, stop the compose stack      |
| `make web-install`      | `npm ci` in `web/` on a fresh clone or a lockfile change; the other web targets run it on their own |
| `make web-dev`          | vite dev server on `:5173`, proxying the api         |
| `make web-build`        | frontend build into `internal/web/dist`              |
| `make web-test`         | frontend typecheck, lint and tests                   |
| `make web-e2e`          | playwright flows in chromium; `E2E_BASE_URL` points them at a real api |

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
| `web`         | `npm ci`, typecheck, lint, test, build and playwright in `web/`   |
| `docker`      | builds the image with buildx, layers cached in the actions cache  |

-   the jobs run in parallel; `setup-go` caches modules and build output keyed on `go.sum`, `setup-node` caches npm keyed on `web/package-lock.json`
-   the go jobs see only `.gitkeep` in `internal/web/dist`, so they test the not-built page and need no node
