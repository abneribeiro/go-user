// vite empties the output folder on build; go:embed needs the folder to exist
// in a clean checkout, so the tracked placeholder is put back after every build.
import { writeFileSync } from "node:fs";

writeFileSync(new URL("../../internal/web/dist/.gitkeep", import.meta.url), "");
