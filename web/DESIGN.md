# design

the ui is a tool for operators who keep the user directory correct. mode: **operate**. ambition shows as precision and restraint, not decoration.

## the one memorable thing

the api's optimistic concurrency is the product's character, so the **revision** is the one element with weight: every user carries a `rev N` mark (the `version` behind the `ETag`). when a save hits a `412`, the form does not just fail: it shows what changed under you, side by side, and lets you keep your edit or take theirs. everything else stays quiet.

## tokens (`src/styles/tokens.css`)

| role            | light     | dark      | use                                   |
|-----------------|-----------|-----------|---------------------------------------|
| `--bg`          | `#F3F5F7` | `#0F1419` | page ground, cool slate, never cream  |
| `--surface`     | `#FFFFFF` | `#161C22` | table, forms, dialog                  |
| `--ink`         | `#141A21` | `#E6EBF0` | text                                  |
| `--muted`       | `#5B6672` | `#8B97A3` | secondary text, ≥ 4.5:1 on surface   |
| `--line`        | `#DDE2E7` | `#26303A` | hairlines, field borders              |
| `--accent`      | `#00708C` | `#3CC4E3` | primary action, focus, links (go cyan darkened for contrast) |
| `--danger`      | `#B3261E` | `#FF8A80` | delete, errors                        |
| `--warn-bg`     | `#FFF6E0` | `#2B2412` | the conflict panel                    |

- type: **Instrument Sans Variable** (bundled with `@fontsource-variable`, no cdn: the api serves `default-src 'self'`). one family. scale 13 / 15 / 18 / 24 / 32. body 15px / 1.5. ids, versions and counts use `font-variant-numeric: tabular-nums`, not a monospace face.
- spacing: 4px base (4, 8, 12, 16, 24, 32, 48). radius: 6px on controls, 10px on the dialog, nothing on the table.
- elevation: only the dialog and toasts get a shadow. no cards with shadows; sections are separated by space and one hairline.

## layout

```
┌───────────────────────────────────────────────────────┐
│ go-user        ● api ready              docs  swagger │  top bar, 56px, hairline below
├───────────────────────────────────────────────────────┤
│ Users  (128)                              [New user]  │  page heading + one primary action
│ ───────────────────────────────────────────────────── │
│ #  name             email               rev  updated  │  dense table, rows link to /users/:id
│ …                                                     │
│ 1–20 of 128        rows [20▾]       ‹ Previous  Next ›│
└───────────────────────────────────────────────────────┘
```

- left aligned, content max-width 960px, 24px gutters (16px under 640px).
- under 640px the table becomes a stacked list: name + email, rev and date on a second line.

## motion

- pressable elements: `transform: scale(0.97)` on `:active`, 120ms `--ease-out`.
- dialog: 180ms opacity + `scale(0.97 → 1)`, centered origin. toasts: 240ms slide from bottom.
- no hover animation on rows (seen dozens of times a day): background colour change only, no transition.
- `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`. never `ease-in`, never `transition: all`.
- `prefers-reduced-motion: reduce` turns every transform off; opacity stays.

## copy

- sentence case, plain verbs. the button that says "Create user" produces the toast "User created"; "Save changes" → "Changes saved"; "Delete user" → "User deleted".
- errors say what happened and what to do, using the api's `detail` when it has one. no apologies.
- empty list: "No users yet." + the "New user" action.
- no all-caps labels, no `→` on buttons, no middle-dot meta strings.

## quality floor

visible `:focus-visible` ring (2px accent, 2px offset), every input has a `<label>`, errors linked with `aria-describedby`, toasts in an `aria-live="polite"` region, dialog traps focus and closes on escape (native `<dialog>`), works from 360px up, both colour schemes via `prefers-color-scheme`.
