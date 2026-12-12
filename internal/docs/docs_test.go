package docs

import (
	"regexp"
	"testing"
)

var (
	externalTag  = regexp.MustCompile(`<(?:script|link)\b[^>]*(?:src|href)="https?://[^"]*"[^>]*>`)
	exactVersion = regexp.MustCompile(`(?:src|href)="https://cdn\.jsdelivr\.net/npm/(?:@[^/"]+/)?[^@/"]+@\d+\.\d+\.\d+/[^"]+"`)
	sriHash      = regexp.MustCompile(`\bintegrity="sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}"`)
	anonCORS     = regexp.MustCompile(`\bcrossorigin="anonymous"`)
)

func TestExternalAssetsArePinnedWithIntegrity(t *testing.T) {
	for name, page := range map[string]string{"scalar": scalarPage, "swagger": swaggerPage} {
		tags := externalTag.FindAllString(page, -1)
		if len(tags) == 0 {
			t.Errorf("%s: found no external assets; the test pattern may be out of date", name)
		}
		for _, tag := range tags {
			if !exactVersion.MatchString(tag) {
				t.Errorf("%s: asset is not pinned to an exact jsdelivr version: %s", name, tag)
			}
			if !sriHash.MatchString(tag) {
				t.Errorf("%s: asset has no integrity hash: %s", name, tag)
			}
			if !anonCORS.MatchString(tag) {
				t.Errorf("%s: asset lacks crossorigin=\"anonymous\": %s", name, tag)
			}
		}
	}
}
