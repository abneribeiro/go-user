# design

the ui is a tool for operators who keep the user directory correct. mode: **operate**. ambition shows as precision and restraint, not decoration.

## the one memorable thing

the api's optimistic concurrency is the product's character, so the **revision** is the one element with weight: every user carries a `rev N` mark (the `version` behind the `ETag`). when a save hits a `412`, the form does not just fail: it shows what changed under you, side by side, and lets you keep your edit or take theirs. everything else stays quiet.

## tokens (`src/styles/tokens.css`)

the light and dark values live in the file; this is what each role is for.

| role            | use                                   |
|-----------------|---------------------------------------|
| `--bg`          | page ground, cool slate, never cream  |
| `--surface`     | table, forms, dialog                  |
| `--ink`         | text                                  |
| `--muted`       | secondary text, ≥ 4.5:1 on surface   |
| `--line`        | hairlines                             |
| `--line-strong` | borders of buttons and fields         |
| `--accent`      | primary action, focus, links (go cyan darkened for contrast) |
| `--danger`      | delete, errors                        |
| `--warn-bg`     | the conflict panel                    |

- type: **Instrument Sans Variable** (bundled with `@fontsource-variable`, no cdn: the api serves `default-src 'self'`). one family. scale 13 / 15 / 18 / 24. body 15px / 1.5. ids, versions and counts use `font-variant-numeric: tabular-nums`, not a monospace face.
- spacing: 4px base (4, 8, 12, 16, 24, 32, 48). radius: 6px on controls, 10px on the dialog, nothing on the table.
- elevation: only the dialog and toasts get a shadow. no cards with shadows; sections are separated by space and one hairline.

## layout

```
┌───────────────────────────────────────────────────────┐
│ go-user        ● api ready          api docs  swagger │  top bar, 56px, hairline below
├───────────────────────────────────────────────────────┤
│ Users 128                                 [New user]  │  page heading, count and one primary action
│ ───────────────────────────────────────────────────── │
│ name             email               rev  updated     │  dense table, the name links to /users/:id
│ …                                            [Delete] │  delete asks first, in a dialog
│ 1–20 of 128        rows [20▾]          Previous  Next │  the page lives in the url
└───────────────────────────────────────────────────────┘
```

- one centred column, at most 960px wide, content left aligned, 24px gutters (16px under 640px).
- under 640px each row of the table stacks: name and delete, then email, then rev and date.

## motion

- pressable elements: `transform: scale(0.97)` on `:active`, 120ms `--ease-out`.
- dialog: 180ms opacity + `scale(0.97 → 1)`, centered origin. toasts: 240ms slide from bottom.
- no hover animation on rows (seen dozens of times a day): background colour change only, no transition.
- `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`. never `ease-in`, never `transition: all`.
- `prefers-reduced-motion: reduce` keeps only opacity and colour transitions, and stops every keyframe animation but the pending spinner, which fades in and out instead of turning.

## copy

- sentence case, plain verbs. a button names its action, and its toast confirms it in the past tense.
- errors say what happened and what to do, using the api's `detail` when it has one. no apologies.
- an empty list says so and offers the one action that fills it.
- no all-caps labels, no `→` on buttons, no middle-dot meta strings.

## quality floor

visible `:focus-visible` ring (2px accent, 2px offset), every input has a `<label>`, errors linked with `aria-describedby`, toasts in an `aria-live="polite"` region, a pending button or one with nothing to do is `aria-disabled`, not `disabled`, so it keeps focus, dialog traps focus and closes on escape (native `<dialog>`), each page has its own title, read out by a live region on a client-side navigation, works from 360px up, both colour schemes via `prefers-color-scheme`.
