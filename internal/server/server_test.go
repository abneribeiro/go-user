package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/abneribeiro/go-user/internal/config"
)

// newTestHandler builds the full chain without a database: only routes that
// never touch it are exercised here; the rest live in the integration suite.
func newTestHandler(t *testing.T) http.Handler {
	t.Helper()
	cfg := config.Config{HandlerTimeout: time.Second, MaxBodyBytes: 1 << 20}
	return New(Deps{Cfg: cfg, Log: discardLogger()})
}

func get(t *testing.T, h http.Handler, target string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, target, nil))
	return rec
}

func TestHealthzThroughFullChain(t *testing.T) {
	rec := get(t, newTestHandler(t), "/healthz")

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
	h := newTestHandler(t)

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
	spec := get(t, newTestHandler(t), "/openapi.yaml").Body.String()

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
	newTestHandler(t).ServeHTTP(rec, req)

	if rec.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("status = %d, wanted 415", rec.Code)
	}
}

func TestUnknownAPIRouteIsProblem(t *testing.T) {
	rec := get(t, newTestHandler(t), "/v1/nope")

	if rec.Code != http.StatusNotFound {
		t.Fatalf("status = %d, wanted 404", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/problem+json" {
		t.Fatalf("Content-Type = %q, wanted application/problem+json", ct)
	}
}

func TestAPIWrongMethodIs405(t *testing.T) {
	req := httptest.NewRequest(http.MethodPut, "/v1/users/1", strings.NewReader(`{}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	newTestHandler(t).ServeHTTP(rec, req)

	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("status = %d, wanted 405", rec.Code)
	}
	if allow := rec.Header().Get("Allow"); !strings.Contains(allow, "PATCH") {
		t.Fatalf("Allow = %q, wanted PATCH listed", allow)
	}
}

// The frontend owns every other GET path, built or not.
func TestFrontendServesAppRoutes(t *testing.T) {
	h := newTestHandler(t)

	for _, path := range []string{"/", "/users/42"} {
		t.Run(path, func(t *testing.T) {
			rec := get(t, h, path)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, wanted 200", rec.Code)
			}
			if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/html") {
				t.Fatalf("Content-Type = %q, wanted text/html", ct)
			}
			if rec.Header().Get("Content-Security-Policy") == "" {
				t.Error("Content-Security-Policy missing")
			}
		})
	}
}
