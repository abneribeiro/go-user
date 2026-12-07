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
| 6     | `requireJSON`     | `415` for a write without `application/json`               |
| 7     | `TimeoutHandler`  | `503` once a handler runs past `HANDLER_TIMEOUT`            |

then `http.ServeMux` routes by method and path, with no router dependency.

## **errors**

-   the domain returns sentinel errors (`ErrNotFound`, `ErrDuplicate`, `ErrConflict`, ...)
-   the repository is the only code that knows postgres error codes: `23505` becomes `ErrDuplicate`
-   `Handler.fail` is the only mapping from domain errors to statuses

| error           | status |
|-----------------|--------|
| `ErrNotFound`   | `404`  |
| `ErrDuplicate`  | `409`  |
| `ErrConflict`   | `412`  |
| `ErrInvalid`, `ErrInvalidEmail`, `ErrConstraint` | `422` |
| anything else   | `500`, logged with the request id; the client gets a generic body |

## **persistence**

-   `database/sql` over the `pgx` driver, with a bounded pool
-   migrations are plain sql files embedded with `go:embed`, applied in name order at startup under a postgres advisory lock, and tracked in `schema_migrations`
-   `email` is unique on `lower(email)`, and the application lowercases before writing so both agree
-   every row carries a `version`: `UPDATE ... WHERE id = $1 AND version = $4` makes a read-modify-write safe without holding a lock across requests
-   lists use `count(*) OVER()` so the total and the page come from the same snapshot
