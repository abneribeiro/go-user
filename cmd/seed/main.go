package main

import (
	"context"
	"log"

	"github.com/abneribeiro/go-user/internal/config"
	"github.com/abneribeiro/go-user/internal/database"
	"github.com/abneribeiro/go-user/internal/user"
)

func main() {
	if err := run(); err != nil {
		log.Fatalf("seed: %v", err)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	ctx := context.Background()
	db, err := database.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer db.Close()

	if err := database.Migrate(ctx, db); err != nil {
		return err
	}

	n, err := user.Seed(ctx, db)
	if err != nil {
		return err
	}
	log.Printf("seed: inserted %d users", n)
	return nil
}
