package server

import (
	"database/sql"
	"log/slog"
	"net/http"
	"strings"

	"github.com/abneribeiro/go-user/internal/config"
	"github.com/abneribeiro/go-user/internal/docs"
	"github.com/abneribeiro/go-user/internal/problem"
	"github.com/abneribeiro/go-user/internal/user"
	"github.com/abneribeiro/go-user/internal/web"
)

type Deps struct {
	Cfg config.Config
	Log *slog.Logger
	DB  *sql.DB
}

func New(d Deps) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		writeStatusOK(w)
	})
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		if err := d.DB.PingContext(r.Context()); err != nil {
			d.Log.ErrorContext(r.Context(), "readiness check failed", slog.Any("error", err))
			problem.Write(w, http.StatusServiceUnavailable, "database unavailable")
			return
		}
		writeStatusOK(w)
	})

	docs.Register(mux)
	user.NewHandler(user.NewPostgresRepository(d.DB), d.Log).RegisterRoutes(mux)

	var h http.Handler = keepStack(fallback(mux, web.Handler()))
	// TimeoutHandler buffers responses and sends its body as text/plain.
	h = http.TimeoutHandler(h, d.Cfg.HandlerTimeout,
		problem.Body(http.StatusServiceUnavailable, "the request took too long"))
	h = requireJSON(h)
	h = maxBytes(d.Cfg.MaxBodyBytes)(h)
	h = secureHeaders(h)
	h = requestLogger(d.Log)(h)
	h = requestID(h)
	h = recoverPanic(d.Log)(h)
	return h
}

// fallback answers what no route matches. A catch-all pattern on the mux would
// turn every other method on every path into a 405, so the frontend stays off
// it: GET and HEAD outside /v1/ get the app, and the mux's own 404 or 405
// becomes problem+json.
func fallback(mux *http.ServeMux, frontend http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h, pattern := mux.Handler(r)
		if pattern != "" {
			mux.ServeHTTP(w, r)
			return
		}

		// With no pattern, h is the mux's text/plain 404 or 405, or its redirect
		// to the clean path: run it on a scratch writer to learn which, and the
		// Allow list of a 405.
		var s scratch
		h.ServeHTTP(&s, r)

		switch {
		case s.status == http.StatusMethodNotAllowed:
			w.Header().Set("Allow", s.Header().Get("Allow"))
			problem.Write(w, http.StatusMethodNotAllowed, "use one of the methods listed in Allow")
		case s.status != http.StatusNotFound:
			h.ServeHTTP(w, r)
		case isPage(r):
			frontend.ServeHTTP(w, r)
		default:
			problem.Write(w, http.StatusNotFound, "no route matches this path")
		}
	})
}

// isPage reports whether r can be a frontend page: a read outside the api.
func isPage(r *http.Request) bool {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		return false
	}
	return r.URL.Path != "/v1" && !strings.HasPrefix(r.URL.Path, "/v1/")
}

// scratch keeps the status and headers of a response and drops its body.
type scratch struct {
	header http.Header
	status int
}

func (s *scratch) Header() http.Header {
	if s.header == nil {
		s.header = http.Header{}
	}
	return s.header
}

func (s *scratch) Write(b []byte) (int, error) { return len(b), nil }

func (s *scratch) WriteHeader(status int) { s.status = status }

func writeStatusOK(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write([]byte(`{"status":"ok"}`))
}
