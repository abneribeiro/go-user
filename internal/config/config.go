package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"time"
)

type Config struct {
	Env             string
	Port            string
	DatabaseURL     string
	ReadTimeout     time.Duration
	WriteTimeout    time.Duration
	HandlerTimeout  time.Duration
	ShutdownTimeout time.Duration
	MaxBodyBytes    int64
}

func Load() (Config, error) {
	var errs []error
	cfg := Config{
		Env:             str("APP_ENV", "development"),
		Port:            str("PORT", "8080"),
		DatabaseURL:     str("DATABASE_URL", ""),
		ReadTimeout:     positive(&errs, "READ_TIMEOUT", 5*time.Second, time.ParseDuration),
		WriteTimeout:    positive(&errs, "WRITE_TIMEOUT", 10*time.Second, time.ParseDuration),
		HandlerTimeout:  positive(&errs, "HANDLER_TIMEOUT", 5*time.Second, time.ParseDuration),
		ShutdownTimeout: positive(&errs, "SHUTDOWN_TIMEOUT", 15*time.Second, time.ParseDuration),
		MaxBodyBytes:    positive(&errs, "MAX_BODY_BYTES", int64(1<<20), parseInt),
	}

	// The handler timeout must fire first, or the 503 never reaches the client.
	if len(errs) == 0 && cfg.HandlerTimeout >= cfg.WriteTimeout {
		errs = append(errs, fmt.Errorf("config: HANDLER_TIMEOUT (%s) must be shorter than WRITE_TIMEOUT (%s)",
			cfg.HandlerTimeout, cfg.WriteTimeout))
	}
	if cfg.DatabaseURL == "" {
		errs = append(errs, errors.New("config: DATABASE_URL is required"))
	}

	if err := errors.Join(errs...); err != nil {
		return Config{}, err
	}
	return cfg, nil
}

func str(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func positive[T int64 | time.Duration](errs *[]error, key string, def T, parse func(string) (T, error)) T {
	raw := os.Getenv(key)
	if raw == "" {
		return def
	}
	v, err := parse(raw)
	if err != nil || v <= 0 {
		*errs = append(*errs, fmt.Errorf("config: %s must be positive, got %q", key, raw))
		return def
	}
	return v
}

func parseInt(s string) (int64, error) { return strconv.ParseInt(s, 10, 64) }
