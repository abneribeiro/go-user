# **api reference**

## **endpoints**

| method | path             | description                          |
|--------|------------------|--------------------------------------|
| GET    | `/healthz`       | liveness, no dependencies            |
| GET    | `/readyz`        | readiness, pings the database        |
| POST   | `/v1/users`      | create a user                        |
| GET    | `/v1/users`      | list users, paginated                |
| GET    | `/v1/users/{id}` | fetch a single user                  |
| PATCH  | `/v1/users/{id}` | partial update, requires `If-Match`  |
| DELETE | `/v1/users/{id}` | delete a user                        |
| GET    | `/docs`          | api reference (scalar)               |
| GET    | `/swagger`       | api reference (swagger ui)           |
| GET    | `/openapi.yaml`  | openapi 3.1 spec                     |

## **behaviour**

-   `GET /v1/users` returns a `{items, total, limit, offset}` envelope; `limit` defaults to 20 and is capped at 100
-   `PATCH` is a read-modify-write, so it requires the `ETag` returned by `GET` in `If-Match`, byte for byte: no header is a `428`, any other tag a `400`, a version that moved on a `412`
-   `DELETE` is not silently idempotent: a user that is not there is a `404`
-   a path no route serves is a `404`, and a method a route does not take is a `405` with `Allow`, both as `problem+json`. a `GET` outside `/v1` is the ui
-   bodies must be `application/json` (`415`), fit `MAX_BODY_BYTES` (`413`), carry no unknown fields and exactly one json document
-   emails are compared against the parsed address, so `Victim <attacker@evil.com>` is rejected, then lowercased to match the `lower(email)` unique index
-   a handler over `HANDLER_TIMEOUT` is cut off with a `503`; every response carries `nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`
-   `X-Request-ID` is reused when the caller sends one, but only after a charset and length check

## **example: conditional update**

```bash
ETAG=$(curl -si localhost:8080/v1/users/1 | grep -i '^etag' | cut -d' ' -f2 | tr -d '\r')
curl -X PATCH localhost:8080/v1/users/1 \
     -H 'Content-Type: application/json' -H "If-Match: $ETAG" \
     -d '{"name":"new name"}'
```

## **configuration**

read from the environment (`.env` is loaded by the `Makefile`). only `DATABASE_URL` is required. an unparseable or non-positive value is a startup error, and `HANDLER_TIMEOUT` must be shorter than `WRITE_TIMEOUT`.

| variable           | default       |
|--------------------|---------------|
| `APP_ENV`          | `development` |
| `PORT`             | `8080`        |
| `DATABASE_URL`     | required      |
| `READ_TIMEOUT`     | `5s`          |
| `WRITE_TIMEOUT`    | `10s`         |
| `HANDLER_TIMEOUT`  | `5s`          |
| `SHUTDOWN_TIMEOUT` | `15s`         |
| `MAX_BODY_BYTES`   | `1048576`     |

`TEST_DATABASE_URL` is read only by the integration tests.
