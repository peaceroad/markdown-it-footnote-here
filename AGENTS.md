# Workflow for updating markdown-it-footnote-here

## Runtime boundaries

- Keep the public scanners in `note-grammar.js` browser-safe and side-effect-free. Both the public API and `index.js` use the same label boundaries for `[^label]` and `[^label]:`. Document scope, numbering, IDs, backlinks, tokens, and rendering belong to the consumer.
- Installing the package or importing `@peaceroad/markdown-it-footnote-here/note-grammar.js` must leave the parser untouched. A companion plugin can use the scanners with a different note renderer. Only `md.use(...)` with the default export registers this plugin.
- Use the active `state` and `md` constructors and utilities for markdown-it 15 compatibility. Avoid imports from `markdown-it/lib/*`.

## Setup and option flow

Start in `index.js`. Trace each changed option through `normalizeOptions`, its group normalizer, and the renderer or rule that consumes it. `buildKindRuntime` prepares settings for each note kind. Escape option strings with `md.utils.escapeHtml` when preparing kind settings, localized HTML, and duplicate warnings.

- Validate options before marking the instance as installed. Removed keys take precedence over unknown keys in the same object. Keep migration errors for removed names and reject attempts to register twice before adding any more rules. A failed validation must allow a corrected first registration.
- Use a fresh markdown-it instance for different options. Keep the `docId` memo, suffix tables, and locale cache private to the installed instance.
- When adding an option, update `README.md`, add fixtures under `test/`, and register them in the `fixtures` list in `test/test.js`.

### References and backlinks

Both `references` and `backlinks` have independent `footnote` and `endnote` settings. Preserve their distinct defaults when an option is omitted or only part of a group is supplied.

- `references.<kind>.prefix` precedes the number in references, leading note labels, and trailing backlink aria-labels. It defaults to `''` for footnotes and `'E'` for endnotes. `brackets.open`, `brackets.close`, and `wrapInSup` in this group affect the reference in the text.
- `backlinks.<kind>.brackets.open` and `.close` wrap the leading label. `content` and `ariaLabelPrefix` apply to trailing links.
- `position` accepts `before`, `after`, `both`, or `none`. Footnotes default to `before` and endnotes to `after`. Keep a visible, unlinked leading label for `after`, `none`, and all unreferenced definitions. Omit every backlink when the definition has no visible reference.
- `backlinks.<kind>.duplicates` selects the return targets at each enabled position. Footnotes default to `first` and endnotes to `all`. Repeated references always have unique IDs and matching backlink targets. Even `first` links to the suffixed first ID.
- `duplicateMarker` selects `alpha` (default) or `numeric`. Keep separate suffix caches for the two formats. Show suffixes on references and leading links only for multiple references with `all` and a leading backlink. For trailing links to multiple targets, include the suffix in each enabled aria-label and show it in the link only with `trailingLabel: 'marker'`. The default is `none` for footnotes and `marker` for endnotes.

### Endnotes and localization

- `endnotes.prefix` classifies source labels. It defaults to `'en-'`, and `''` disables endnotes. DOM IDs and classes always use `fn` or `en`, independently of the source and display prefixes.
- `endnotes.section` omits empty `id` and `className` values. A nonempty `label` becomes an aria-label by default or a heading with `useHeading: true`. Normalize `headingLevel` to an integer from 1 through 6, falling back to 2.
- For `backlinks.<kind>.ariaLabelPrefix` and `endnotes.section.label`, `null` and `undefined` select automatic text. Explicit strings including `''` bypass locale lookup for that field. Resolve the locale only when an automatic value is actually rendered.
- In `locales/index.js`, stop at the first supported locale from `env.locale`, `env.preferredLocales[0]`, `env.lang`, `env.language`, `env.preferredLanguage`, and `env.preferredLanguages[0]`. Fall back to English. Only own catalog keys identify supported locales.
- Reuse the bounded locale cache and attach the resolved runtime privately to the current core state. Keep it off `env`. Cache section markup and create fresh tokens per document. Reparse or call `md.render(src, env)` after changing the locale or `docId`. Rendering the old tokens again leaves HTML generated during core processing unchanged.

## Rule order and state ownership

1. `footnote_reset` runs before `block` and clears plugin-owned note and diagnostic state on a reused `env`. Preserve unrelated host state.
2. `footnote_def` runs before `reference`. Register definitions in `env.footnotes` or `env.endnotes` in definition order. For duplicate definitions, `duplicates.policy` defaults to `warn`. Both `warn` and `ignore` keep the first definition. Tokenize the duplicate body to advance the block parser, discard its tokens, and restore plugin-owned state so nested definitions cannot leak. `strict` throws.
3. `footnote_ref` runs after `image`. Resolve the label against the same kind used during block parsing. Advance the cursor on a successful silent match. Only a real match increments the count and emits a token with `id`, `isEndnote`, and `refOrdinal`.
4. `footnote_image_alt` runs in `inline.ruler2`. Image descriptions share the parent environment. Restore literal markers in alt text, correct the shared counts, and adjust subsequent ordinals in that inline block. Check nested images and the next paragraph.
5. `footnote_anchor` runs after `linkify`, leaving source lines intact for `curly_attributes`. Preserve filtered container attributes and reserve generated IDs and roles. Validate stored indexes against live tokens and fall back to a balanced scan if they shifted.
   - Read `md.renderer.rules.footnote_space` once per parse. Use a separate token only for a registered renderer. Preserve ordinary text merging otherwise. Check an empty attribute-only paragraph and a paragraph containing a decoded space.
   - Insert the label and any trailing backlinks in the first and last paragraphs. For a non-paragraph edge, `scheduleParagraph` copies the nearest map from that end of the note.
   - Group insertions by original index. Both paragraphs of an empty note can share one position. Preserve their order with one splice at a single site or one backward expansion for multiple sites. Preserve the token array object and leave the unaffected prefix untouched.
6. `footnote_error_style` injects one style block only when `duplicates.injectStyle` is enabled and warnings exist. Under `warn`, expose `env.footnoteHereDiagnostics.duplicateDefinitions` and use the classes `footnote-error`, `footnote-error-backlink`, and `footnote-error-message` for the block, link, and message respectively. Escape `duplicates.message`. There is no callback hook.
7. `endnotes_move` validates note pairs and collects endnotes by ID before changing the token array. Abort the move for malformed pairs, duplicate or invalid IDs, or missing endnotes. Compact the gaps between outer ranges and append nested endnotes as separate list items in note-number order. Keep section attributes in the order `aria-label`, `id`, `class`, `role`.

## Rendering and IDs

- `installRenderers` installs `footnote_ref`, `footnote_open`, `footnote_close`, `footnote_anchor`, and `footnote_anchor_name`. Keep the reference href and note container ID aligned when a host replaces, wraps, or removes the anchor-name rule. Pass the original renderer options to overrides.
- URL-encode `env.docId` consistently for note and reference IDs. Reuse the encoded value within a reference and invalidate the memo when the raw value changes. Rendering without `env` must tolerate missing note counts. Repeated rendering of the same tokens must preserve reference ordinals.

## Tests and packaging

- Run `npm test`. Keep alternating `[Markdown]` and `[HTML]` blocks in fixtures. Missing files, empty suites, malformed pairs, and output mismatches must fail the test run.
- Use `check(name, assertions)` in `test/test.js` for direct checks of option interactions, escaping, strict mode, style count, environment reuse, renderer overrides, and non-paragraph note edges. For link changes, verify visible labels and that every generated backlink targets an emitted ID. Exercise different footnote and endnote settings in the same document.
- For markdown-it upgrades, compare ordinary reference links, image alt text, linkify boundaries, entities, and table handling against plain markdown-it at the token and environment level.
- Keep scanner assertions in `test/note-grammar.js`. Use UTF-16 code-unit offsets and return `null` for invalid inputs or non-matches. Labels stop at the first `]` without escape processing. Reject U+0000 through U+0020 and preserve acceptance of U+007F, U+0085, U+00A0, and U+3000.
- Exercise the packed root entry and every documented scanner export through the installed subpath in `test/package-boundary.js`. Audit existing deep imports before introducing an `exports` map.
- For performance work, `npm run bench` gives fixed-corpus median render times. Measure the affected rule separately when comparing token edits. Include a single early insertion with a long tail and a dense set of sibling notes.
- While the package is pre-1.0, treat a new public subpath or other backward-compatible public API as a minor release unless the project adopts another policy. Keep `package.json` and tracked lockfile root versions aligned. This repository ignores `package-lock.json`. Leave it untracked.
