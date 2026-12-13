// Package web serves the embedded frontend build, with a fallback to
// index.html so client-side routes survive a reload.
package web

import (
	"embed"
	"io"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

// all: keeps .gitkeep, so the package compiles before the first build.
//
//go:embed all:dist
var dist embed.FS

// The vite build has no inline scripts or styles, so nothing needs 'unsafe-inline'.
const csp = "default-src 'self'; img-src 'self' data:; style-src 'self'; font-src 'self'; " +
	"connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"

const notBuiltPage = `<!doctype html>
<html lang="en">
<head>
  <title>go-user</title>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body>
  <h1>the frontend is not built</h1>
  <p>run <code>make web-build</code> and restart the api. the api itself works: see <a href="/docs">/docs</a>.</p>
</body>
</html>`

// Handler serves the embedded build, or a page that says to build it.
func Handler() http.Handler {
	// Sub only fails on an invalid directory name.
	sub, _ := fs.Sub(dist, "dist")
	return newHandler(sub)
}

// newHandler takes the build output as fsys, so tests can pass an fstest.MapFS.
func newHandler(fsys fs.FS) http.Handler {
	if _, err := fs.Stat(fsys, "index.html"); err != nil {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			setHTMLHeaders(w)
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = io.WriteString(w, notBuiltPage)
		})
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Clean against a rooted path so ".." can never climb above dist.
		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")

		if name != "" && serveFile(w, r, fsys, name) {
			return
		}
		// A missing hashed asset is a stale tab after a deploy: html in place of
		// a script only turns into a confusing mime error in the browser.
		if strings.HasPrefix(name, "assets/") {
			http.NotFound(w, r)
			return
		}
		serveFile(w, r, fsys, "index.html")
	})
}

// serveFile reports false when name is not a regular file, leaving the
// response untouched. Directories are never listed.
func serveFile(w http.ResponseWriter, r *http.Request, fsys fs.FS, name string) bool {
	if !fs.ValidPath(name) {
		return false
	}
	f, err := fsys.Open(name)
	if err != nil {
		return false
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		return false
	}
	content, ok := f.(io.ReadSeeker)
	if !ok {
		return false
	}

	switch {
	case strings.HasPrefix(name, "assets/"):
		// vite puts a content hash in every file name under assets/.
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	case path.Ext(name) == ".html":
		setHTMLHeaders(w)
	default:
		w.Header().Set("Cache-Control", "no-cache")
	}

	// ServeContent sets Content-Type from the extension and handles HEAD and Range.
	http.ServeContent(w, r, name, info.ModTime(), content)
	return true
}

// setHTMLHeaders makes the browser revalidate the page, so a deploy is picked
// up on the next load, and restricts what the page may load.
func setHTMLHeaders(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Content-Security-Policy", csp)
}
