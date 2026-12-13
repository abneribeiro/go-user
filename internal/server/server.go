package server

import (
	"database/sql"
	"log/slog"
	"net/http"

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
	// Last, and only as a convenience: GET / is the least specific pattern, so
	// the order of registration does not change which handler wins.
	web.Register(mux)

	// TimeoutHandler buffers responses and sends its body as text/plain.
	var h http.Handler = http.TimeoutHandler(mux, d.Cfg.HandlerTimeout,
		problem.Body(http.StatusServiceUnavailable, "the request took too long"))
	h = requireJSON(h)
	h = maxBytes(d.Cfg.MaxBodyBytes)(h)
	h = secureHeaders(h)
	h = requestLogger(d.Log)(h)
	h = requestID(h)
	h = recoverPanic(d.Log)(h)
	return h
}

func writeStatusOK(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write([]byte(`{"status":"ok"}`))
}
