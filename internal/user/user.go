package user

import (
	"errors"
	"fmt"
	"net/mail"
	"strings"
	"time"
)

var (
	ErrNotFound     = errors.New("user not found")
	ErrInvalid      = errors.New("invalid user")
	ErrInvalidEmail = errors.New("invalid email")
	ErrDuplicate    = errors.New("user already exists")
	// ErrConflict means the stored version no longer matches the one the client read.
	ErrConflict = errors.New("version conflict")
	// ErrConstraint keeps a generic message: the constraint name belongs in the log.
	ErrConstraint = errors.New("request violates a data constraint")
)

type User struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Email     string    `json:"email"`
	Version   int       `json:"version"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type CreateInput struct {
	Name  string `json:"name"`
	Email string `json:"email"`
}

func (in *CreateInput) Validate() error {
	in.Name = strings.TrimSpace(in.Name)
	in.Email = normalizeEmail(in.Email)
	return validate(in.Name, in.Email)
}

type UpdateInput struct {
	Name  *string `json:"name"`
	Email *string `json:"email"`
}

func (in *UpdateInput) Apply(u *User) error {
	if in.Name != nil {
		u.Name = strings.TrimSpace(*in.Name)
	}
	if in.Email != nil {
		u.Email = normalizeEmail(*in.Email)
	}
	return validate(u.Name, u.Email)
}

func validate(name, email string) error {
	switch {
	case name == "" || email == "":
		return fmt.Errorf("%w: name and email are required", ErrInvalid)
	case len([]rune(name)) > 50:
		return fmt.Errorf("%w: name must be at most 50 characters", ErrInvalid)
	case len([]rune(email)) > 200:
		return fmt.Errorf("%w: email must be at most 200 characters", ErrInvalid)
	}

	// mail.ParseAddress accepts "Victim <attacker@evil.com>"; only a bare address is allowed.
	addr, err := mail.ParseAddress(email)
	if err != nil || addr.Name != "" || addr.Address != email {
		return fmt.Errorf("%w: expected a plain address like name@example.com", ErrInvalidEmail)
	}
	return nil
}

// normalizeEmail lowercases to match the lower(email) unique index.
func normalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}
