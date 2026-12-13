<div align="center">
  <br />
  <h3><b>go-user</b></h3>
  <p>a production-shaped rest api for user management, written with the go standard library and a postgres driver.</p>
</div>

<br />

## **overview**

-   a crud api over a single `users` resource, backed by postgres through `pgx`
-   no framework, no orm, no di container: just `net/http` and `database/sql`
-   errors as `application/problem+json` (rfc 9457), from a single domain-to-status translation point
-   structured logging with `log/slog`, request ids threaded through `context.Context`
-   openapi 3.1 spec served with scalar and swagger ui
-   a svelte frontend in `web/`, built with vite and embedded in the binary with `go:embed`: one process, one origin, no cors
-   stack: `go 1.26`, `postgres 16`, `svelte 5`, `vite`, `docker`

## **design & trade-offs**

-   **optimistic concurrency over last-write-wins:** `PATCH` is a read-modify-write, so it requires the `ETag` from `GET` in `If-Match`. no header is a `428`, a stale version is a `412`. concurrent updates are rejected instead of silently merged.
-   **migrations on boot, behind a lock:** sql migrations are embedded with `go:embed` and applied at startup under a postgres advisory lock, so several replicas starting at once do not race each other.
-   **fail loudly on config:** `DATABASE_URL` is the only required variable. a variable set to something unparseable is a startup error, not a silent fallback.
-   **strict input:** bodies must be `application/json`, fit `MAX_BODY_BYTES`, carry no unknown fields and exactly one json document. emails are compared against the parsed address, so `Victim <attacker@evil.com>` is rejected.
-   **shutdown and packaging:** graceful shutdown on `SIGTERM`/`SIGINT`, and a multi-stage distroless image running as non-root.

## **quickstart**

needs go 1.26 and either docker or a running postgres. the frontend also needs node 22.

```bash
cp .env.example .env
make db-up      # postgres on localhost:5433, with a users_test database
make run        # api on localhost:8080
make seed       # optional: ten sample users, safe to run twice
make web-build  # optional: the ui, embedded on the next make run
```

the ui is at [localhost:8080](http://localhost:8080) once built; without a build, `/` says so and the api works as usual. for frontend work, `make web-dev` serves it on [localhost:5173](http://localhost:5173) with hot reload and proxies the api to the `PORT` from `.env` (`8080` by default).

then open [localhost:8080/docs](http://localhost:8080/docs) (scalar) or [localhost:8080/swagger](http://localhost:8080/swagger) (swagger ui). the raw spec is at `/openapi.yaml`.

or run everything in containers:

```bash
docker compose up --build -d
docker compose run --rm --entrypoint /seed api   # optional seed
```

## **testing**

```bash
make test               # unit tests, no external dependencies
make test-race          # same, with the race detector
make test-integration   # repository and full http flow against real postgres
make lint               # gofmt and go vet
make web-test           # frontend typecheck, lint and tests
```

details on the integration database and ci are in [development](docs/development.md).

## **docs**

-   [api reference and configuration](docs/api.md)
-   [architecture](docs/architecture.md): layout, request lifecycle, errors and persistence
-   [development](docs/development.md): local setup, frontend, docker, testing and ci
-   the design decisions behind this code (native routing, hand-written middleware, embedded migrations, `problem+json`) are walked through in [building a rest api in go without frameworks](https://www.abneribeiro.com/go-crud)

## **license**

-   [mit](LICENSE)
