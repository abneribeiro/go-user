package web

import (
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

const indexHTML = `<!doctype html><div id="root"></div>`

// newTestMux registers a fake build next to two api-shaped routes, the way
// server.New registers the real one.
func newTestMux(t *testing.T, files fstest.MapFS) *http.ServeMux {
	t.Helper()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /v1/users/{id}", func(w http.ResponseWriter, r *http.Request) {})
	mux.HandleFunc("PATCH /v1/users/{id}", func(w http.ResponseWriter, r *http.Request) {})
	register(mux, files)
	return mux
}

func builtFS() fstest.MapFS {
	return fstest.MapFS{
		"index.html":           {Data: []byte(indexHTML)},
		"favicon.svg":          {Data: []byte(`<svg xmlns="http://www.w3.org/2000/svg"/>`)},
		"assets/index-abc.js":  {Data: []byte(`console.log(1)`)},
		"assets/index-abc.css": {Data: []byte(`body{}`)},
	}
}

func do(t *testing.T, h http.Handler, method, target string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, target, nil))
	return rec
}

func TestServesAssetsWithLongCache(t *testing.T) {
	mux := newTestMux(t, builtFS())

	cases := []struct{ path, contentType, body string }{
		{"/assets/index-abc.js", "text/javascript", "console.log(1)"},
		{"/assets/index-abc.css", "text/css", "body{}"},
	}
	for _, c := range cases {
		t.Run(c.path, func(t *testing.T) {
			rec := do(t, mux, http.MethodGet, c.path)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, wanted 200", rec.Code)
			}
			if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, c.contentType) {
				t.Errorf("Content-Type = %q, wanted %s", ct, c.contentType)
			}
			if cc := rec.Header().Get("Cache-Control"); cc != "public, max-age=31536000, immutable" {
				t.Errorf("Cache-Control = %q", cc)
			}
			if got := rec.Body.String(); got != c.body {
				t.Errorf("body = %q", got)
			}
		})
	}
}

func TestHeadServesHeadersOnly(t *testing.T) {
	rec := do(t, newTestMux(t, builtFS()), http.MethodHead, "/assets/index-abc.js")

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, wanted 200", rec.Code)
	}
	if rec.Header().Get("Content-Length") != "14" {
		t.Errorf("Content-Length = %q, wanted 14", rec.Header().Get("Content-Length"))
	}
	if rec.Body.Len() != 0 {
		t.Errorf("HEAD wrote a body: %q", rec.Body.String())
	}
}

func TestServesIndexForAppRoutes(t *testing.T) {
	mux := newTestMux(t, builtFS())

	for _, p := range []string{"/", "/index.html", "/users/new", "/users/42", "/assets"} {
		t.Run(p, func(t *testing.T) {
			rec := do(t, mux, http.MethodGet, p)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, wanted 200", rec.Code)
			}
			if rec.Body.String() != indexHTML {
				t.Fatalf("body = %q, wanted index.html", rec.Body.String())
			}
			if ct := rec.Header().Get("Content-Type"); ct != "text/html; charset=utf-8" {
				t.Errorf("Content-Type = %q", ct)
			}
			if cc := rec.Header().Get("Cache-Control"); cc != "no-cache" {
				t.Errorf("Cache-Control = %q, wanted no-cache", cc)
			}
			if got := rec.Header().Get("Content-Security-Policy"); got != csp {
				t.Errorf("Content-Security-Policy = %q", got)
			}
		})
	}
}

func TestOtherRootFilesRevalidate(t *testing.T) {
	rec := do(t, newTestMux(t, builtFS()), http.MethodGet, "/favicon.svg")

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, wanted 200", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "image/svg+xml" {
		t.Errorf("Content-Type = %q", ct)
	}
	if cc := rec.Header().Get("Cache-Control"); cc != "no-cache" {
		t.Errorf("Cache-Control = %q, wanted no-cache", cc)
	}
}

func TestMissingAssetIs404(t *testing.T) {
	rec := do(t, newTestMux(t, builtFS()), http.MethodGet, "/assets/index-old.js")

	if rec.Code != http.StatusNotFound {
		t.Fatalf("status = %d, wanted 404", rec.Code)
	}
	if strings.Contains(rec.Body.String(), indexHTML) {
		t.Fatal("a missing asset got index.html")
	}
}

func TestUnknownAPIPathIsProblem(t *testing.T) {
	mux := newTestMux(t, builtFS())

	for _, p := range []string{"/v1/nope", "/v1/", "/v1/users/1/extra"} {
		t.Run(p, func(t *testing.T) {
			rec := do(t, mux, http.MethodGet, p)
			if rec.Code != http.StatusNotFound {
				t.Fatalf("status = %d, wanted 404", rec.Code)
			}
			if ct := rec.Header().Get("Content-Type"); ct != "application/problem+json" {
				t.Errorf("Content-Type = %q", ct)
			}
		})
	}
}

func TestAPIMethodNotAllowedIsKept(t *testing.T) {
	rec := do(t, newTestMux(t, builtFS()), http.MethodPut, "/v1/users/1")

	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("status = %d, wanted 405", rec.Code)
	}
	if allow := rec.Header().Get("Allow"); !strings.Contains(allow, "PATCH") {
		t.Errorf("Allow = %q, wanted PATCH listed", allow)
	}
}

func TestNotBuiltPage(t *testing.T) {
	mux := newTestMux(t, fstest.MapFS{".gitkeep": {}})

	for _, p := range []string{"/", "/users/42"} {
		t.Run(p, func(t *testing.T) {
			rec := do(t, mux, http.MethodGet, p)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, wanted 200", rec.Code)
			}
			if !strings.Contains(rec.Body.String(), "make web-build") {
				t.Fatalf("body does not mention make web-build: %q", rec.Body.String())
			}
			if ct := rec.Header().Get("Content-Type"); ct != "text/html; charset=utf-8" {
				t.Errorf("Content-Type = %q", ct)
			}
			if got := rec.Header().Get("Content-Security-Policy"); got != csp {
				t.Errorf("Content-Security-Policy = %q", got)
			}
		})
	}
}

func TestTraversalStaysInDist(t *testing.T) {
	h := newHandler(mustSub(t, fstest.MapFS{
		"go.mod":          {Data: []byte("module secret")},
		"dist/index.html": {Data: []byte(indexHTML)},
	}))

	// Called without the mux, which would otherwise clean the path first.
	for _, target := range []string{
		"/../go.mod",
		"/%2e%2e/go.mod",
		"/assets/..%2f..%2fgo.mod",
		"/..%5cgo.mod",
	} {
		t.Run(target, func(t *testing.T) {
			rec := do(t, h, http.MethodGet, target)
			if strings.Contains(rec.Body.String(), "secret") {
				t.Fatalf("status %d served a file outside dist", rec.Code)
			}
		})
	}
}

func TestEmbeddedBuildRegisters(t *testing.T) {
	mux := http.NewServeMux()
	Register(mux)

	// Holds with or without a build: either the app or the not-built page.
	rec := do(t, mux, http.MethodGet, "/")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, wanted 200", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "text/html; charset=utf-8" {
		t.Errorf("Content-Type = %q", ct)
	}
}

func mustSub(t *testing.T, fsys fs.FS) fs.FS {
	t.Helper()
	sub, err := fs.Sub(fsys, "dist")
	if err != nil {
		t.Fatal(err)
	}
	return sub
}
