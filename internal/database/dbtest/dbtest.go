// Package dbtest gives integration tests a migrated, empty Postgres database.
package dbtest

import (
	"context"
	"database/sql"
	"os"
	"testing"

	"github.com/abneribeiro/go-user/internal/database"
)

// New connects to TEST_DATABASE_URL, applies the migrations and empties the
// users table before and after the test. It skips the test when the variable
// is unset. Packages share the database, so run them with go test -p 1.
func New(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}

	ctx := context.Background()
	db, err := database.Open(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	if err := database.Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}

	truncate := func() {
		if _, err := db.ExecContext(ctx, "TRUNCATE users RESTART IDENTITY"); err != nil {
			t.Fatal(err)
		}
	}
	truncate()
	t.Cleanup(func() {
		truncate()
		db.Close()
	})
	return db
}
