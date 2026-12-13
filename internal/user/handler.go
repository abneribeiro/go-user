package user

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/abneribeiro/go-user/internal/problem"
)

const (
	defaultLimit = 20
	maxLimit     = 100
)

type Handler struct {
	repo Repository
	log  *slog.Logger
}

func NewHandler(repo Repository, log *slog.Logger) *Handler {
	return &Handler{repo: repo, log: log}
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	var in CreateInput
	if err := decode(r, &in); err != nil {
		writeDecodeErr(w, err)
		return
	}
	if err := in.Validate(); err != nil {
		h.fail(w, r, err)
		return
	}

	u := User{Name: in.Name, Email: in.Email}
	if err := h.repo.Create(r.Context(), &u); err != nil {
		h.fail(w, r, err)
		return
	}

	w.Header().Set("Location", "/v1/users/"+strconv.FormatInt(u.ID, 10))
	w.Header().Set("ETag", etag(u.Version))
	writeJSON(w, http.StatusCreated, u)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	u, err := h.repo.Get(r.Context(), id)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	w.Header().Set("ETag", etag(u.Version))
	writeJSON(w, http.StatusOK, u)
}

type page struct {
	Items  []User `json:"items"`
	Total  int    `json:"total"`
	Limit  int    `json:"limit"`
	Offset int    `json:"offset"`
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	f, err := parseFilter(r)
	if err != nil {
		problem.Write(w, http.StatusBadRequest, err.Error())
		return
	}
	items, total, err := h.repo.List(r.Context(), f)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	if items == nil {
		items = []User{}
	}
	writeJSON(w, http.StatusOK, page{Items: items, Total: total, Limit: f.Limit, Offset: f.Offset})
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	want, err := parseIfMatch(r)
	switch {
	case errors.Is(err, errNoIfMatch):
		problem.Write(w, http.StatusPreconditionRequired, err.Error())
		return
	case err != nil:
		problem.Write(w, http.StatusBadRequest, err.Error())
		return
	}

	var in UpdateInput
	if err := decode(r, &in); err != nil {
		writeDecodeErr(w, err)
		return
	}

	u, err := h.repo.Get(r.Context(), id)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	if u.Version != want {
		h.fail(w, r, ErrConflict)
		return
	}
	if err := in.Apply(&u); err != nil {
		h.fail(w, r, err)
		return
	}
	// The repository re-checks u.Version: the row may have changed since Get.
	if err := h.repo.Update(r.Context(), &u); err != nil {
		h.fail(w, r, err)
		return
	}
	w.Header().Set("ETag", etag(u.Version))
	writeJSON(w, http.StatusOK, u)
}

func (h *Handler) delete(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if err := h.repo.Delete(r.Context(), id); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// fail is the single mapping from domain errors to HTTP statuses.
func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		problem.Write(w, http.StatusNotFound, "user not found")
	case errors.Is(err, ErrDuplicate):
		problem.Write(w, http.StatusConflict, "user already exists")
	case errors.Is(err, ErrConflict):
		problem.Write(w, http.StatusPreconditionFailed,
			"the user changed since you read it: GET it again and retry with the new ETag")
	case errors.Is(err, ErrConstraint):
		h.log.ErrorContext(r.Context(), "constraint violation", slog.Any("error", err))
		problem.Write(w, http.StatusUnprocessableEntity, ErrConstraint.Error())
	case errors.Is(err, ErrInvalid):
		problem.Write(w, http.StatusUnprocessableEntity, err.Error())
	default:
		h.log.ErrorContext(r.Context(), "unhandled error", slog.Any("error", err))
		problem.Write(w, http.StatusInternalServerError, "internal server error")
	}
}

var errSingleObject = errors.New("body must contain a single JSON object")

func decode(r *http.Request, dst any) error {
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return err
	}
	err := dec.Decode(&struct{}{})
	var maxErr *http.MaxBytesError
	switch {
	case errors.Is(err, io.EOF):
		return nil
	case errors.As(err, &maxErr):
		return err
	default:
		return errSingleObject
	}
}

func writeDecodeErr(w http.ResponseWriter, err error) {
	var maxErr *http.MaxBytesError
	var typeErr *json.UnmarshalTypeError
	var synErr *json.SyntaxError

	switch {
	case errors.As(err, &maxErr):
		problem.Write(w, http.StatusRequestEntityTooLarge,
			fmt.Sprintf("body must not exceed %d bytes", maxErr.Limit))
	case errors.As(err, &typeErr):
		problem.Write(w, http.StatusBadRequest,
			fmt.Sprintf("field %q has the wrong type", typeErr.Field))
	case errors.As(err, &synErr):
		problem.Write(w, http.StatusBadRequest,
			fmt.Sprintf("malformed JSON at byte %d", synErr.Offset))
	case errors.Is(err, io.EOF):
		problem.Write(w, http.StatusBadRequest, "body must not be empty")
	case errors.Is(err, io.ErrUnexpectedEOF):
		problem.Write(w, http.StatusBadRequest, "malformed JSON body: unexpected end of input")
	case errors.Is(err, errSingleObject):
		problem.Write(w, http.StatusBadRequest, errSingleObject.Error())
	case strings.HasPrefix(err.Error(), "json: unknown field "):
		problem.Write(w, http.StatusBadRequest,
			"unknown field "+strings.TrimPrefix(err.Error(), "json: unknown field "))
	default:
		problem.Write(w, http.StatusBadRequest, "malformed JSON body")
	}
}

var (
	errNoIfMatch  = errors.New("If-Match is required: send the ETag returned by GET /v1/users/{id}")
	errBadIfMatch = errors.New(`If-Match must be a strong ETag like "3"`)
)

func etag(version int) string { return strconv.Quote(strconv.Itoa(version)) }

func parseIfMatch(r *http.Request) (int, error) {
	raw := strings.TrimSpace(r.Header.Get("If-Match"))
	if raw == "" {
		return 0, errNoIfMatch
	}
	// "*" would be a blind overwrite; weak tags never match under RFC 9110.
	if raw == "*" || strings.HasPrefix(raw, "W/") {
		return 0, errBadIfMatch
	}
	if len(raw) < 2 || raw[0] != '"' || raw[len(raw)-1] != '"' {
		return 0, errBadIfMatch
	}
	// Atoi also reads "+1" and "01" as 1, but a strong ETag matches byte for byte.
	v, err := strconv.Atoi(raw[1 : len(raw)-1])
	if err != nil || v < 1 || etag(v) != raw {
		return 0, errBadIfMatch
	}
	return v, nil
}

func parseFilter(r *http.Request) (Filter, error) {
	q := r.URL.Query()
	f := Filter{Limit: defaultLimit}

	if v := q.Get("limit"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > maxLimit {
			return f, fmt.Errorf("limit must be between 1 and %d", maxLimit)
		}
		f.Limit = n
	}
	if v := q.Get("offset"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 0 {
			return f, errors.New("offset must be zero or greater")
		}
		f.Offset = n
	}
	return f, nil
}

func pathID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id < 1 {
		problem.Write(w, http.StatusBadRequest, "id must be a positive integer")
		return 0, false
	}
	return id, true
}

// writeJSON marshals before WriteHeader so a failure can still become a 500.
func writeJSON(w http.ResponseWriter, status int, v any) {
	buf, err := json.Marshal(v)
	if err != nil {
		problem.Write(w, http.StatusInternalServerError, "internal server error")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(buf)
}
