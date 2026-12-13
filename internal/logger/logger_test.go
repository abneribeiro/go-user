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

	for name, c := range map[string]struct {
		l    *slog.Logger
		want string
	}{
		"logger":    {log, `"msg":"hello","request_id":"abc"}`},
		"With":      {log.With("k", "v"), `"msg":"hello","k":"v","request_id":"abc"}`},
		"WithGroup": {log.WithGroup("g"), `"msg":"hello","g":{"request_id":"abc"}}`},
	} {
		buf.Reset()
		c.l.InfoContext(ctx, "hello")
		if !strings.HasSuffix(strings.TrimSpace(buf.String()), c.want) {
			t.Errorf("%s: got %s, wanted it to end in %s", name, buf.String(), c.want)
		}
	}
}
