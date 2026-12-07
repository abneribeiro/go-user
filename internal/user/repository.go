package user

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5/pgconn"
)

type Repository interface {
	Create(ctx context.Context, u *User) error
	Get(ctx context.Context, id int64) (User, error)
	List(ctx context.Context, f Filter) ([]User, int, error)
	Update(ctx context.Context, u *User) error
	Delete(ctx context.Context, id int64) error
}

type Filter struct {
	Limit  int
	Offset int
}

type Postgres struct {
	db *sql.DB
}

func NewPostgresRepository(db *sql.DB) *Postgres {
	return &Postgres{db: db}
}

const columns = `id, name, email, version, created_at, updated_at`

type scanner interface {
	Scan(dest ...any) error
}

func scanUser(s scanner, u *User) error {
	return s.Scan(&u.ID, &u.Name, &u.Email, &u.Version, &u.CreatedAt, &u.UpdatedAt)
}

func (r *Postgres) Create(ctx context.Context, u *User) error {
	const q = `INSERT INTO users (name, email) VALUES ($1, $2) RETURNING ` + columns
	return translate(scanUser(r.db.QueryRowContext(ctx, q, u.Name, u.Email), u))
}

func (r *Postgres) Get(ctx context.Context, id int64) (User, error) {
	const q = `SELECT ` + columns + ` FROM users WHERE id = $1`
	var u User
	err := scanUser(r.db.QueryRowContext(ctx, q, id), &u)
	return u, translate(err)
}

func (r *Postgres) List(ctx context.Context, f Filter) ([]User, int, error) {
	const q = `SELECT count(*) OVER(), ` + columns + `
	           FROM users ORDER BY id DESC LIMIT $1 OFFSET $2`

	rows, err := r.db.QueryContext(ctx, q, f.Limit, f.Offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	users := make([]User, 0, f.Limit)
	var total int
	for rows.Next() {
		var u User
		if err := rows.Scan(&total, &u.ID, &u.Name, &u.Email, &u.Version, &u.CreatedAt, &u.UpdatedAt); err != nil {
			return nil, 0, err
		}
		users = append(users, u)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}

	// The window count is absent when the page is empty, e.g. an offset past the end.
	if len(users) == 0 {
		if err := r.db.QueryRowContext(ctx, `SELECT count(*) FROM users`).Scan(&total); err != nil {
			return nil, 0, err
		}
	}
	return users, total, nil
}

// Update matches on u.Version, the version the caller read, and bumps it.
func (r *Postgres) Update(ctx context.Context, u *User) error {
	const q = `UPDATE users
	           SET name = $2, email = $3, version = version + 1, updated_at = now()
	           WHERE id = $1 AND version = $4
	           RETURNING ` + columns

	err := scanUser(r.db.QueryRowContext(ctx, q, u.ID, u.Name, u.Email, u.Version), u)
	if errors.Is(err, sql.ErrNoRows) {
		if _, getErr := r.Get(ctx, u.ID); errors.Is(getErr, ErrNotFound) {
			return ErrNotFound
		}
		return ErrConflict
	}
	return translate(err)
}

func (r *Postgres) Delete(ctx context.Context, id int64) error {
	res, err := r.db.ExecContext(ctx, `DELETE FROM users WHERE id = $1`, id)
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func translate(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}

	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "23505": // unique_violation
			return ErrDuplicate
		case "23514": // check_violation
			return fmt.Errorf("%w: %s", ErrConstraint, pgErr.ConstraintName)
		}
	}
	return err
}
