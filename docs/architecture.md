# **architecture**

## **layout**

```
cmd/api/              entrypoint: config, database, migrations, http server, graceful shutdown
cmd/seed/             inserts sample users, safe to run twice
internal/config/      environment parsing and validation
internal/database/    connection pool and embedded sql migrations
internal/database/dbtest/   migrated, empty database for integration tests
internal/docs/        openapi spec, scalar and swagger ui
internal/logger/      slog handler that adds the request id
internal/problem/     rfc 9457 problem+json responses
internal/server/      routes and the middleware chain
internal/user/        the users feature: model, validation, handlers, repository, seed
internal/web/         the embedded frontend build and the spa fallback
web/                  the frontend source: vite, svelte 5, typescript
```

-   one package per feature: `internal/user` owns its http handlers, its sql and its errors
-   `server.New` is the only place that wires dependencies together

## **request lifecycle**

middlewares, outermost first:

| order | middleware        | job                                                         |
|-------|-------------------|-------------------------------------------------------------|
| 1     | `recoverPanic`    | turns a panic into a `500`, installs the single response wrapper |
| 2     | `requestID`       | reuses a safe `X-Request-ID` or generates one, puts it in the context |
| 3     | `requestLogger`   | one log line per request: method, path, status, bytes, latency |
| 4     | `secureHeaders`   | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` |
| 5     | `maxBytes`        | caps the body at `MAX_BODY_BYTES`                           |
| 6     | `requireJSON`     | `415` for a `POST`, `PUT` or `PATCH` without `application/json`, routed or not |
| 7     | `TimeoutHandler`  | `503` once a handler runs past `HANDLER_TIMEOUT`            |
| 8     | `keepStack`       | carries a panic's stack out of `TimeoutHandler`'s goroutine, so `recoverPanic` logs where the handler failed |

then `http.ServeMux` routes by method and path, with no router dependency.

## **frontend**

`internal/web` embeds `internal/web/dist` with `go:embed all:dist`. it is not a pattern on the mux: `server.New` hands it the requests no route matches.

| no route matches                         | answer                                                       |
|------------------------------------------|--------------------------------------------------------------|
| an unclean path, such as `//users/42`    | the mux's redirect to the clean path, as for a path with a route |
| a path whose routes take other methods   | `405` as `problem+json`, with the mux's `Allow`              |
| any other `GET` or `HEAD` outside `/v1`  | the frontend: a file from the build if the path names one, else `index.html` with `200`, so `/users/42` survives a reload |
| anything else                            | `404` as `problem+json`                                      |

-   a catch-all pattern such as `GET /` would make every other method on every path a `405`, so the frontend stays off the mux. `ServeMux.Handler` tells whether a request has a route, and the mux's own text/plain `404` or `405` becomes `problem+json`
-   paths are cleaned against `/` before the lookup, and directories are never listed
-   a missing file under `assets/` is a `404`: an old tab asking for a hashed bundle from the previous deploy gets an error, not html it would try to run as a script
-   without a build, every path the frontend owns serves a short page that says to run `make web-build`

| response                | `Cache-Control`                       |
|-------------------------|---------------------------------------|
| `assets/*`              | `public, max-age=31536000, immutable`: vite puts a content hash in each name |
| everything else         | `no-cache`: revalidated, so a deploy shows up on the next load |

html responses also carry a `Content-Security-Policy` that allows only same-origin scripts, styles, fonts and requests (plus `data:` images), no framing, and no inline code: the vite build emits none.

## **errors**

-   the domain returns sentinel errors (`ErrNotFound`, `ErrDuplicate`, `ErrConflict`, ...)
-   the repository is the only code that knows postgres error codes: `23505` becomes `ErrDuplicate`
-   `Handler.fail` is the only mapping from domain errors to statuses

| error           | status |
|-----------------|--------|
| `ErrNotFound`   | `404`  |
| `ErrDuplicate`  | `409`  |
| `ErrConflict`   | `412`  |
| `ErrInvalid`, `ErrConstraint` | `422` |
| anything else   | `500`, logged with the request id; the client gets a generic body |

## **persistence**

-   `database/sql` over the `pgx` driver, with a bounded pool
-   migrations are plain sql files embedded with `go:embed`, applied in name order at startup under a postgres advisory lock, and tracked in `schema_migrations`
-   `email` is unique on `lower(email)`, and the application lowercases before writing so both agree
-   every row carries a `version`: `UPDATE ... WHERE id = $1 AND version = $4` makes a read-modify-write safe without holding a lock across requests
-   lists use `count(*) OVER()` so the total and the page come from the same snapshot
