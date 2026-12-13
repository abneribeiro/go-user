package logger

import (
	"context"
	"log/slog"
	"os"
)

type ctxkey struct{}

func WithRequestID(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, ctxkey{}, id)
}

type handler struct {
	slog.Handler
}

func (h handler) Handle(ctx context.Context, r slog.Record) error {
	if id, _ := ctx.Value(ctxkey{}).(string); id != "" {
		r.AddAttrs(slog.String("request_id", id))
	}
	return h.Handler.Handle(ctx, r)
}

// WithAttrs and WithGroup keep the wrapper, or a logger from With would log
// without the request id. Under WithGroup the id lands inside the group, as
// every attribute of the record does.
func (h handler) WithAttrs(attrs []slog.Attr) slog.Handler {
	return handler{h.Handler.WithAttrs(attrs)}
}

func (h handler) WithGroup(name string) slog.Handler {
	return handler{h.Handler.WithGroup(name)}
}

func New(env string) *slog.Logger {
	var base slog.Handler = slog.NewTextHandler(os.Stdout, nil)
	if env == "production" {
		base = slog.NewJSONHandler(os.Stdout, nil)
	}
	return slog.New(handler{Handler: base})
}
