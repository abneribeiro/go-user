package server

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/abneribeiro/go-user/internal/config"
)

// newTestHandler builds the full chain on db. Without one, only the routes that
// never touch it can run; the rest live in the integration suite.
func newTestHandler(db *sql.DB) http.Handler {
	cfg := config.Config{HandlerTimeout: 5 * time.Second, MaxBodyBytes: 1 << 20}
	return New(Deps{Cfg: cfg, Log: discardLogger(), DB: db})
}

func get(t *testing.T, h http.Handler, target string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, target, nil))
	return rec
}

func TestHealthzThroughFullChain(t *testing.T) {
	rec := get(t, newTestHandler(nil), "/healthz")

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, wanted 200", rec.Code)
	}
	if got := rec.Body.String(); got != `{"status":"ok"}` {
		t.Fatalf("body = %s", got)
	}
	if rec.Header().Get("X-Request-ID") == "" {
		t.Error("X-Request-ID missing")
	}
	if rec.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Error("secure headers missing")
	}
}

func TestDocsRoutes(t *testing.T) {
	h := newTestHandler(nil)

	cases := []struct {
		path, contentType, contains string
	}{
		{"/openapi.yaml", "application/yaml", "openapi: 3.1"},
		{"/docs", "text/html", "@scalar/api-reference"},
		{"/swagger", "text/html", "swagger-ui"},
	}
	for _, c := range cases {
		t.Run(c.path, func(t *testing.T) {
			rec := get(t, h, c.path)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, wanted 200", rec.Code)
			}
			if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, c.contentType) {
				t.Fatalf("Content-Type = %q, wanted %s", ct, c.contentType)
			}
			if !strings.Contains(rec.Body.String(), c.contains) {
				t.Fatalf("body does not mention %q", c.contains)
			}
		})
	}
}

func TestSpecDocumentsEveryRoute(t *testing.T) {
	spec := get(t, newTestHandler(nil), "/openapi.yaml").Body.String()

	for _, path := range []string{"/healthz:", "/readyz:", "/v1/users:", "/v1/users/{id}:"} {
		if !strings.Contains(spec, "  "+path) {
			t.Errorf("spec does not document %s", strings.TrimSuffix(path, ":"))
		}
	}
}

func TestUserRoutesRequireJSON(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/v1/users", strings.NewReader(`{}`))
	req.Header.Set("Content-Type", "text/plain")
	rec := httptest.NewRecorder()
	newTestHandler(nil).ServeHTTP(rec, req)

	if rec.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("status = %d, wanted 415", rec.Code)
	}
}

func TestOversizedBodyIs413(t *testing.T) {
	h := newTestHandler(nil)

	cases := []struct{ name, body string }{
		{"long value", `{"name":"` + strings.Repeat("a", 1<<20) + `"}`},
		{"padding after the object", `{"name":"a","email":"a@example.com"}` + strings.Repeat(" ", 1<<20)},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/v1/users", strings.NewReader(c.body))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)

			if rec.Code != http.StatusRequestEntityTooLarge {
				t.Fatalf("status = %d, wanted 413 (%s)", rec.Code, rec.Body)
			}
			if ct := rec.Header().Get("Content-Type"); ct != "application/problem+json" {
				t.Errorf("Content-Type = %q, wanted application/problem+json", ct)
			}
		})
	}
}

// Without a catch-all on the mux, a missing route is a 404 for every method,
// and a real route keeps its 405, both as problem+json.
func TestUnmatchedRequestsAreProblems(t *testing.T) {
	h := newTestHandler(nil)

	cases := []struct {
		method, target string
		status         int
		allow          string
	}{
		{http.MethodGet, "/v1", http.StatusNotFound, ""},
		{http.MethodGet, "/v1/nope", http.StatusNotFound, ""},
		{http.MethodPost, "/v1/nope", http.StatusNotFound, ""},
		{http.MethodDelete, "/v1/users/1/extra", http.StatusNotFound, ""},
		{http.MethodDelete, "/nope", http.StatusNotFound, ""},
		{http.MethodPut, "/v1/users/1", http.StatusMethodNotAllowed, "DELETE, GET, HEAD, PATCH"},
		{http.MethodDelete, "/v1/users", http.StatusMethodNotAllowed, "GET, HEAD, POST"},
		{http.MethodPost, "/healthz", http.StatusMethodNotAllowed, "GET, HEAD"},
	}
	for _, c := range cases {
		t.Run(c.method+" "+c.target, func(t *testing.T) {
			req := httptest.NewRequest(c.method, c.target, strings.NewReader(`{}`))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)

			if rec.Code != c.status {
				t.Fatalf("status = %d, wanted %d", rec.Code, c.status)
			}
			if ct := rec.Header().Get("Content-Type"); ct != "application/problem+json" {
				t.Errorf("Content-Type = %q, wanted application/problem+json", ct)
			}
			if allow := rec.Header().Get("Allow"); allow != c.allow {
				t.Errorf("Allow = %q, wanted %q", allow, c.allow)
			}
		})
	}
}

// An unclean path gets the mux's redirect to its clean form, routed or not.
func TestUncleanPathsRedirect(t *testing.T) {
	h := newTestHandler(nil)

	cases := []struct{ method, target, location string }{
		{http.MethodGet, "//healthz", "/healthz"},
		{http.MethodGet, "//v1/nope", "/v1/nope"},
		{http.MethodGet, "/users/../v1/nope", "/v1/nope"},
		{http.MethodHead, "//users/42", "/users/42"},
		{http.MethodDelete, "//v1/users", "/v1/users"},
	}
	for _, c := range cases {
		t.Run(c.method+" "+c.target, func(t *testing.T) {
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, httptest.NewRequest(c.method, c.target, nil))

			if loc := rec.Header().Get("Location"); rec.Code < 300 || rec.Code > 399 || loc != c.location {
				t.Fatalf("status = %d, Location = %q, wanted a redirect to %s", rec.Code, loc, c.location)
			}
		})
	}
}

// The frontend owns every other GET and HEAD path, built or not.
func TestFrontendServesAppRoutes(t *testing.T) {
	h := newTestHandler(nil)

	for _, method := range []string{http.MethodGet, http.MethodHead} {
		for _, path := range []string{"/", "/users/42", "/users/new"} {
			t.Run(method+" "+path, func(t *testing.T) {
				rec := httptest.NewRecorder()
				h.ServeHTTP(rec, httptest.NewRequest(method, path, nil))

				if rec.Code != http.StatusOK {
					t.Fatalf("status = %d, wanted 200", rec.Code)
				}
				if ct := rec.Header().Get("Content-Type"); ct != "text/html; charset=utf-8" {
					t.Fatalf("Content-Type = %q, wanted text/html; charset=utf-8", ct)
				}
				if rec.Header().Get("Content-Security-Policy") == "" {
					t.Error("Content-Security-Policy missing")
				}
			})
		}
	}
}
