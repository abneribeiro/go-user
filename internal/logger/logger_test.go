package logger

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"testing"
)

func TestLogsCarryTheRequestID(t *testing.T) {
	var buf bytes.Buffer
	log := slog.New(handler{slog.NewJSONHandler(&buf, nil)})
	ctx := WithRequestID(context.Background(), "abc")

	for name, l := range map[string]*slog.Logger{
		"logger":    log,
		"With":      log.With("k", "v"),
		"WithGroup": log.WithGroup("g"),
	} {
		buf.Reset()
		l.InfoContext(ctx, "hello")
		if !strings.Contains(buf.String(), `"request_id":"abc"`) {
			t.Errorf("%s: no request id in %s", name, buf.String())
		}
	}
}
