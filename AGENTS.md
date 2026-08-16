# Workflow for Updating markdown-it-footnote-here

This document captures the current implementation workflow, especially around footnotes/endnotes.

## Code overview
- `note-grammar.js`:
  - Browser-safe pure scanners for `[^label]` references and `[^label]:` definitions.
  - Owns the single label-boundary implementation used by both the public API and `index.js`; it does not own note scope, numbering, IDs, backlinks, tokens, or rendering.
  - Importing the grammar subpath must not register this plugin or require consumers to use its footnote rendering; companion plugins may combine the scanners with another footnote implementation.
- `index.js`:
  - markdown-it 15 compatibility: use constructors and utilities from the active `state` / `md` instance; do not import `markdown-it/lib/*` package internals.
  - Rendering helpers: `render_footnote_ref`, `render_footnote_open/close`, `render_footnote_anchor`, and `createAfterBackLinkToken`.
  - Renderer compatibility: `footnote_ref` and `footnote_open` resolve note target ids via renderer rule `footnote_anchor_name`, so custom renderer overrides keep reference `href` values aligned with rendered note ids.
  - Parsing: custom block rule `footnote_def`, inline rule `footnote_ref`, core rule `footnote_anchor`, style injection rule `footnote_error_style`, and `endnotes_move` to append endnotes at the end.
  - Options are normalized into four groups: `references`, `backlinks`, `endnotes`, and `duplicates`.
  - Runtime note config is precomputed per kind (`footnote`, `endnote`) so renderer/core hot paths only read finished kind configs.
  - Endnote handling: labels starting with `endnotes.prefix` (default `en-`) are endnotes; DOM ids/classes still use fixed `en`.
  - Duplicate definition handling: `duplicates.policy` (`warn|ignore|strict`), diagnostics in `env.footnoteHereDiagnostics.duplicateDefinitions`, optional style injection via `duplicates.injectStyle`.
  - Security: option strings are escaped before HTML output via `safeOptions`.
  - Locale-aware defaults: `backlinks.<kind>.ariaLabelPrefix` and `endnotes.section.label` use built-in localized defaults when their normalized option value is `null`; locale resolution reads `env.locale`, `env.preferredLocales`, compatibility fallbacks (`env.lang`, `env.language`, `env.preferredLanguage`, `env.preferredLanguages`), then falls back to English. Resolved runtimes are cached per plugin instance and per core state, not exposed on `env`.
  - `env.docId` is URL-encoded and consistently applied to note/ref ids; cached encoding must track `env.docId` changes on reused env objects.
  - Long-lived helper caches (`docId` memo, suffix tables) live in the plugin-instance closure, not module-global state.
  - Applying the plugin twice to the same markdown-it instance is unsupported and fails fast; use a fresh markdown-it instance for a different option set.

## Adding features / making changes
1) Review normalized options and runtime builders in `index.js`.
2) Keep DOM prefixes stable:
   - Footnotes use `fn`; endnotes use `en` for ids/classes (`en1`, `en-ref1`, etc.).
3) Parsing flow:
   - `footnote_def` registers notes into `env.footnotes` or `env.endnotes` based on `endnotes.prefix`.
   - On duplicate labels, behavior depends on `duplicates.policy`.
   - Duplicate bodies are tokenized only to advance block state, then discarded; plugin-owned `env` state is restored so nested definitions inside a discarded duplicate cannot create dangling references.
   - `footnote_ref` resolves references from `env.footnotes` / `env.endnotes` and tags tokens with `isEndnote` plus a stable per-note reference ordinal for duplicate-marker rendering.
4) Rendering flow:
   - Locale-aware defaults are resolved lazily during core transforms, reused from a bounded plugin-instance cache, and attached privately to the current core state for the rest of that pass.
   - Note ranges use validated parse-time indexes on the normal fast path and fall back to a balanced scan of the current token stream after earlier core-rule insertions; standalone label/backlink paragraphs are scheduled and inserted in one backward expansion pass.
   - `footnote_anchor` injects leading labels/backlinks into note content.
   - If a note starts with a non-paragraph block, `footnote_anchor` inserts a standalone leading `<p>` for the note label/backlink.
   - `createAfterBackLinkToken` injects trailing backlinks only when `backlinks.<kind>.position` includes `after`, and uses the per-render localized `aria-label` prefix unless an explicit option string overrides it.
   - If a note ends with a non-paragraph block, trailing backlinks are emitted in a standalone trailing `<p>` so they stay at the end of the note.
   - `footnote_error_style` injects one `<style>` block only when enabled and duplicates exist.
   - `endnotes_move` validates balanced endnote tokens, removes endnote blocks from inline positions, flattens nested endnotes by note id, and appends a `<section>` (attributes ordered aria-label -> id -> class -> role), using the localized section label unless an explicit option string overrides it.
5) When adding options:
   - Update `README.md` and add fixtures under `test/`.
   - Extend `test/test.js` to load the new fixtures.
   - Keep removed option names fail-fast. Do not silently reintroduce old aliases.
6) When adding a public subpath or other backward-compatible public API:
   - Treat it as a minor release while the package is pre-1.0 unless the project explicitly adopts another versioning policy.
   - Keep `package.json` and any tracked lockfile root entry on the same version. This repository intentionally ignores `package-lock.json`; do not force-add it only for a release bump.

## Testing
- Run `npm test` (uses `test/note-grammar.js`, `test/package-boundary.js`, `test/test.js`, and fixtures under `test/`).
- Optional perf check: run `npm run bench` for a fixed-corpus median render measurement.
- Fixtures format: alternating `[Markdown]` and `[HTML]` blocks.
- Keep direct assertions in `test/test.js` for non-fixture edge cases (env reuse, strict mode, style injection count, escaping, `docId` behavior, non-paragraph note starts/ends, removed-option failures, per-kind backlink customization).
- Keep pure scanner input/offset/grammar assertions in `test/note-grammar.js`, including current acceptance of U+007F, U+0085, U+00A0, and U+3000.
- Keep the published tarball root/subpath import contract in `test/package-boundary.js`, and exercise every documented scanner export from the installed subpath.
- On markdown-it major upgrades, keep no-op token/env parity checks for ordinary reference links, image alt content, linkify boundaries, and entity decoding.

## Notes
- The documented pure API is the extension-bearing subpath `@peaceroad/markdown-it-footnote-here/note-grammar.js`; do not add an `exports` map in the same compatibility change without auditing existing deep imports.
- Package installation and subpath import are not plugin activation. Only the default export passed to `md.use(...)` may register the footnote block/inline/core/renderer rules; keep `note-grammar.js` side-effect-free.
- Public scanners return `null` for invalid inputs/non-matches, use UTF-16 code-unit offsets, reject label code units U+0000 through U+0020, and treat the first `]` as the label terminator without escape processing.
- `references.footnote` / `references.endnote` each accept:
  - `prefix`
  - `brackets.open` / `brackets.close`
  - `wrapInSup`
- `backlinks.footnote` / `backlinks.endnote` each accept:
  - `position`: `before | after | both | none`
  - `duplicates`: `first | all`
  - `brackets.open` / `brackets.close`
  - `content`
  - `duplicateMarker`: `alpha | numeric`
  - `trailingLabel`: `none | marker`
  - `ariaLabelPrefix`
- Current defaults intentionally differ by kind:
  - footnotes: `position: 'before'`, `duplicates: 'first'`, `trailingLabel: 'none'`
  - endnotes: `position: 'after'`, `duplicates: 'all'`, `trailingLabel: 'marker'`
  - both kinds default to `duplicateMarker: 'alpha'`; alphabetic suffixes keep repeated-reference markers visually distinct from note numbers.
- `endnotes.prefix` disables endnotes when empty.
- `endnotes.section.useHeading` true: render `<h{headingLevel}>` with `endnotes.section.label`; false: use `aria-label` without heading.
- `endnotes.section.headingLevel` is normalized to an integer in `1..6` and defaults to `2`.
- `backlinks.<kind>.ariaLabelPrefix` and `endnotes.section.label` accept explicit strings. `null` / `undefined` means locale-aware auto, while `''` is an explicit empty override.
- Locale-aware defaults are part of the parse/core pipeline contract. If locale changes, run `md.render(src, env)` again or re-parse the source; `renderer.render(existingTokens, ...)` does not rewrite localized HTML that was already baked into tokens.
- Duplicate markers are always applied to ref/backlink ids when a note is referenced multiple times; visible suffixes are only added where the active backlink mode requires them.
- Notes with `position: 'after'` or `position: 'none'` still render a leading non-link label span so the note number remains visible.
- Unreferenced note definitions still render their visible label, but backlink anchors are omitted so the plugin does not emit broken `href` targets.
- For notes that start or end with non-paragraph blocks (lists, headings, fences, blockquotes), the plugin may insert standalone label/backlink paragraphs to keep numbering and return links visible.
- For duplicate warnings, classes/messages are:
  - block: `footnote-error`
  - backlink: `footnote-error-backlink`
  - message span: `footnote-error-message`
- `duplicates.policy` has no callback hook yet; diagnostics are available at `env.footnoteHereDiagnostics.duplicateDefinitions` when policy is `warn`.
- `docId` encoding cache must invalidate when `env.docId` changes on a reused `env` object.
- Renderer rules should tolerate missing `env` (for example, inline-only renders) and treat missing notes as empty to avoid crashes.
- `footnote_anchor_name` overrides must keep note reference `href` and note container `id` aligned; add regression tests when touching note-id generation.
- Do not register the plugin twice on the same markdown-it instance; setup should throw before duplicate block/inline/core rules can be added.
