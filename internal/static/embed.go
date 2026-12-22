package static

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var embeddedFS embed.FS

// Dist returns the embedded frontend filesystem rooted at dist/.
func Dist() (fs.FS, error) {
	return fs.Sub(embeddedFS, "dist")
}
