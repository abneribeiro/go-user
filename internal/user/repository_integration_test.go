//go:build integration

package user_test

import (
	"context"
	"errors"
	"testing"

	"github.com/abneribeiro/go-user/internal/database/dbtest"
	"github.com/abneribeiro/go-user/internal/user"
)

func TestRepositoryDuplicateEmail(t *testing.T) {
	ctx := context.Background()
	repo := user.NewPostgresRepository(dbtest.New(t))

	first := user.User{Name: "John Doe", Email: "john@example.com"}
	if err := repo.Create(ctx, &first); err != nil {
		t.Fatal(err)
	}

	// The unique index is on lower(email): only the casing differs.
	second := user.User{Name: "Someone Else", Email: "JOHN@EXAMPLE.COM"}
	if err := repo.Create(ctx, &second); !errors.Is(err, user.ErrDuplicate) {
		t.Fatalf("err = %v, wanted ErrDuplicate", err)
	}
}

func TestRepositoryOptimisticLocking(t *testing.T) {
	ctx := context.Background()
	repo := user.NewPostgresRepository(dbtest.New(t))

	u := user.User{Name: "Abner", Email: "abner@example.com"}
	if err := repo.Create(ctx, &u); err != nil {
		t.Fatal(err)
	}
	if u.Version != 1 {
		t.Fatalf("version after create = %d, wanted 1", u.Version)
	}

	stale := u
	u.Name = "Abner Ribeiro"
	if err := repo.Update(ctx, &u); err != nil {
		t.Fatal(err)
	}
	if u.Version != 2 {
		t.Fatalf("version after update = %d, wanted 2", u.Version)
	}

	stale.Email = "other@example.com"
	if err := repo.Update(ctx, &stale); !errors.Is(err, user.ErrConflict) {
		t.Fatalf("err = %v, wanted ErrConflict", err)
	}

	if err := repo.Delete(ctx, u.ID); err != nil {
		t.Fatal(err)
	}
	if err := repo.Update(ctx, &u); !errors.Is(err, user.ErrNotFound) {
		t.Fatalf("err = %v, wanted ErrNotFound", err)
	}
}

func TestRepositoryMissingUser(t *testing.T) {
	ctx := context.Background()
	repo := user.NewPostgresRepository(dbtest.New(t))

	if _, err := repo.Get(ctx, 999); !errors.Is(err, user.ErrNotFound) {
		t.Fatalf("Get: err = %v, wanted ErrNotFound", err)
	}
	if err := repo.Delete(ctx, 999); !errors.Is(err, user.ErrNotFound) {
		t.Fatalf("Delete: err = %v, wanted ErrNotFound", err)
	}
}

func TestRepositoryList(t *testing.T) {
	ctx := context.Background()
	db := dbtest.New(t)
	repo := user.NewPostgresRepository(db)

	seeded, err := user.Seed(ctx, db)
	if err != nil {
		t.Fatal(err)
	}

	items, total, err := repo.List(ctx, user.Filter{Limit: 2, Offset: 1})
	if err != nil {
		t.Fatal(err)
	}
	if total != seeded {
		t.Fatalf("total = %d, wanted %d", total, seeded)
	}
	if len(items) != 2 || items[0].ID <= items[1].ID {
		t.Fatalf("items = %+v, wanted two users newest first", items)
	}

	// Past the end the page is empty, but the total still describes the table.
	items, total, err = repo.List(ctx, user.Filter{Limit: 10, Offset: 1000})
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 0 || total != seeded {
		t.Fatalf("past the end: %d items, total %d; wanted 0 items, total %d", len(items), total, seeded)
	}
}

func TestSeedIsIdempotent(t *testing.T) {
	ctx := context.Background()
	db := dbtest.New(t)

	first, err := user.Seed(ctx, db)
	if err != nil {
		t.Fatal(err)
	}
	if first == 0 {
		t.Fatal("first seed inserted nothing")
	}

	second, err := user.Seed(ctx, db)
	if err != nil {
		t.Fatal(err)
	}
	if second != 0 {
		t.Fatalf("second seed inserted %d users, wanted 0", second)
	}
}
