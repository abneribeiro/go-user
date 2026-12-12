package config

import (
	"strings"
	"testing"
	"time"
)

func setEnv(t *testing.T, kv map[string]string) {
	t.Helper()
	for _, k := range []string{"APP_ENV", "PORT", "DATABASE_URL", "READ_TIMEOUT",
		"WRITE_TIMEOUT", "HANDLER_TIMEOUT", "SHUTDOWN_TIMEOUT", "MAX_BODY_BYTES"} {
		t.Setenv(k, kv[k])
	}
}

func withDB(kv ...string) map[string]string {
	env := map[string]string{"DATABASE_URL": "postgres://x"}
	for i := 0; i+1 < len(kv); i += 2 {
		env[kv[i]] = kv[i+1]
	}
	return env
}

func TestLoadDefaults(t *testing.T) {
	setEnv(t, withDB())

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	want := Config{
		Env:             "development",
		Port:            "8080",
		DatabaseURL:     "postgres://x",
		ReadTimeout:     5 * time.Second,
		WriteTimeout:    10 * time.Second,
		HandlerTimeout:  5 * time.Second,
		ShutdownTimeout: 15 * time.Second,
		MaxBodyBytes:    1 << 20,
	}
	if cfg != want {
		t.Fatalf("cfg = %+v\nwanted %+v", cfg, want)
	}
}

func TestLoadOverrides(t *testing.T) {
	setEnv(t, withDB("PORT", "9000", "HANDLER_TIMEOUT", "2s", "MAX_BODY_BYTES", "512"))

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != "9000" || cfg.HandlerTimeout != 2*time.Second || cfg.MaxBodyBytes != 512 {
		t.Fatalf("overrides not applied: %+v", cfg)
	}
}

func TestLoadRejectsBadValues(t *testing.T) {
	cases := []struct {
		name    string
		env     map[string]string
		wantErr string
	}{
		{"missing database url", map[string]string{}, "DATABASE_URL"},
		{"malformed duration", withDB("READ_TIMEOUT", "fast"), "READ_TIMEOUT"},
		{"negative duration", withDB("SHUTDOWN_TIMEOUT", "-1s"), "SHUTDOWN_TIMEOUT"},
		{"malformed number", withDB("MAX_BODY_BYTES", "abc"), "MAX_BODY_BYTES"},
		{"zero number", withDB("MAX_BODY_BYTES", "0"), "MAX_BODY_BYTES"},
		{"handler timeout not below write timeout",
			withDB("HANDLER_TIMEOUT", "10s", "WRITE_TIMEOUT", "10s"), "HANDLER_TIMEOUT"},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			setEnv(t, c.env)

			_, err := Load()
			if err == nil || !strings.Contains(err.Error(), c.wantErr) {
				t.Fatalf("err = %v, wanted it to mention %s", err, c.wantErr)
			}
		})
	}
}

func TestLoadReportsEveryBadValue(t *testing.T) {
	setEnv(t, map[string]string{"READ_TIMEOUT": "fast", "MAX_BODY_BYTES": "-1"})

	_, err := Load()
	for _, key := range []string{"READ_TIMEOUT", "MAX_BODY_BYTES", "DATABASE_URL"} {
		if err == nil || !strings.Contains(err.Error(), key) {
			t.Errorf("err = %v, wanted it to mention %s", err, key)
		}
	}
}
