package user

import (
	"context"
	"database/sql"
)

var seedUsers = []CreateInput{
	{Name: "Ada Lovelace", Email: "ada@example.com"},
	{Name: "Alan Turing", Email: "alan@example.com"},
	{Name: "Grace Hopper", Email: "grace@example.com"},
	{Name: "Edsger Dijkstra", Email: "edsger@example.com"},
	{Name: "Barbara Liskov", Email: "barbara@example.com"},
	{Name: "Donald Knuth", Email: "donald@example.com"},
	{Name: "Margaret Hamilton", Email: "margaret@example.com"},
	{Name: "Ken Thompson", Email: "ken@example.com"},
	{Name: "Radia Perlman", Email: "radia@example.com"},
	{Name: "Rob Pike", Email: "rob@example.com"},
}

// Seed inserts a fixed set of sample users, skipping emails that already
// exist, and reports how many it inserted.
func Seed(ctx context.Context, db *sql.DB) (int, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	const q = `INSERT INTO users (name, email) VALUES ($1, $2)
	           ON CONFLICT ((lower(email))) DO NOTHING`
	var inserted int64
	for _, u := range seedUsers {
		res, err := tx.ExecContext(ctx, q, u.Name, u.Email)
		if err != nil {
			return 0, err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return 0, err
		}
		inserted += n
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return int(inserted), nil
}
