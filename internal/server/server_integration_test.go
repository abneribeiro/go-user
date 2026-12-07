//go:build integration

package server

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/abneribeiro/go-user/internal/config"
	"github.com/abneribeiro/go-user/internal/database/dbtest"
)

func TestUserLifecycle(t *testing.T) {
	cfg := config.Config{HandlerTimeout: 5 * time.Second, MaxBodyBytes: 1 << 20}
	srv := httptest.NewServer(New(Deps{Cfg: cfg, Log: discardLogger(), DB: dbtest.New(t)}))
	defer srv.Close()

	call := func(method, path, body string, headers ...string) *http.Response {
		t.Helper()
		var r io.Reader
		if body != "" {
			r = strings.NewReader(body)
		}
		req, err := http.NewRequest(method, srv.URL+path, r)
		if err != nil {
			t.Fatal(err)
		}
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		for i := 0; i+1 < len(headers); i += 2 {
			req.Header.Set(headers[i], headers[i+1])
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { res.Body.Close() })
		return res
	}
	expect := func(res *http.Response, status int) {
		t.Helper()
		if res.StatusCode != status {
			b, _ := io.ReadAll(res.Body)
			t.Fatalf("%s %s = %d, wanted %d (%s)",
				res.Request.Method, res.Request.URL.Path, res.StatusCode, status, b)
		}
	}

	expect(call(http.MethodGet, "/readyz", ""), http.StatusOK)

	res := call(http.MethodPost, "/v1/users", `{"name":"Ada","email":"ADA@example.com"}`)
	expect(res, http.StatusCreated)
	location := res.Header.Get("Location")

	res = call(http.MethodGet, location, "")
	expect(res, http.StatusOK)
	etag := res.Header.Get("ETag")
	var u struct{ Email string }
	if err := json.NewDecoder(res.Body).Decode(&u); err != nil {
		t.Fatal(err)
	}
	if u.Email != "ada@example.com" {
		t.Fatalf("email = %q, wanted it lowercased", u.Email)
	}

	expect(call(http.MethodPost, "/v1/users", `{"name":"Copy","email":"ada@example.com"}`), http.StatusConflict)

	expect(call(http.MethodPatch, location, `{"name":"Ada Lovelace"}`, "If-Match", etag), http.StatusOK)
	expect(call(http.MethodPatch, location, `{"name":"Stale"}`, "If-Match", etag), http.StatusPreconditionFailed)

	res = call(http.MethodGet, "/v1/users", "")
	expect(res, http.StatusOK)
	var page struct{ Total int }
	if err := json.NewDecoder(res.Body).Decode(&page); err != nil {
		t.Fatal(err)
	}
	if page.Total != 1 {
		t.Fatalf("total = %d, wanted 1", page.Total)
	}

	expect(call(http.MethodDelete, location, ""), http.StatusNoContent)
	expect(call(http.MethodGet, location, ""), http.StatusNotFound)
}
