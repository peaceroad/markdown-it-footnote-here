# markdown-it-footnote-here

This is a [markdown-it](https://github.com/markdown-it/markdown-it) plugin and a further fork of [markdown-it-footnote-here](https://github.com/uyumyuuy/markdown-it-footnote-here), which is itself a fork of the original [markdown-it-footnote](https://github.com/markdown-it/markdown-it-footnote) plugin.

This plugin inserts footnotes just below paragraphs.

The input Markdown and the output HTML are as follows.

Markdown:

```md
A paragraph.[^1]

[^1]: A footnote.

A paragraph.
```

HTML:

```html
<p>A paragraph.<a href="#fn1" id="fn-ref1" class="fn-noteref" role="doc-noteref">[1]</a></p>
<aside id="fn1" class="fn" role="doc-footnote">
<p><a href="#fn-ref1" class="fn-backlink" role="doc-backlink">[1]</a> A footnote.</p>
</aside>
<p>A paragraph.</p>
```

Notice.
- When multiple instances of the same footnote number appear in the main content, the default behavior is that the backlink from the footnote will refer to the first instance.
- Note markers in image descriptions stay literal in the image's `alt` text. For example, in `![Map[^a]](map.png) See the map[^a]`, only the reference after the image receives a backlink.
- Endnotes default to a trailing backlink style, and repeated endnote references render backlinks for all occurrences with visible `a`, `b`, `c`, ... suffix markers.
- When the same footnote/endnote label is defined multiple times, behavior is controlled by `duplicates.policy` (default: `warn`).
- When a note starts or ends with a non-paragraph block such as a list, heading, blockquote, or fence, the plugin inserts standalone label/backlink paragraphs as needed so numbering and return links remain visible.
- If an endnote definition is nested inside another note definition, endnotes are flattened into separate `<li>` elements in note-number order so the generated `<ol>` remains structurally valid.

## Endnotes

When a footnote label starts with `endnotes.prefix` (default: `en-`), it is collected at the end of the document and rendered as endnotes. This is a source-only classification marker: it is not used as the visible label or DOM prefix. As with ordinary named footnotes, the remainder of the source label identifies the note but does not determine its displayed number. The reference/backlink label for endnotes uses `references.endnote.prefix` (default: `E`), so endnotes appear as `[E1]`, `[E2]`, ... DOM ids/classes continue to use the fixed `en` prefix. By default, endnotes render the visible label at the start of the note body and the return link at the end.

Markdown:

```md
A paragraph.[^en-1]

[^en-1]: An endnote.

A paragraph.
```

HTML:

```html
<p>A paragraph.<a href="#en1" id="en-ref1" class="en-noteref" role="doc-noteref">[E1]</a></p>
<p>A paragraph.</p>
<section aria-label="Notes" id="endnotes" role="doc-endnotes">
<ol>
<li id="en1">
<p><span class="en-label">[E1]</span> An endnote. <a href="#en-ref1" class="en-backlink" role="doc-backlink" aria-label="Back to reference E1">↩</a></p>
</li>
</ol>
</section>
```

## Use

```js
import mdit from 'markdown-it'
import mditFootnoteHere from '@peaceroad/markdown-it-footnote-here'

const md = mdit().use(mditFootnoteHere)
md.render(/*...*/) // See examples above
```

## Optional attributes

This plugin works without attrs. For Markdown attributes, install upstream `markdown-it-attrs` or the `@peaceroad/markdown-it-attrs` fork in your application. Register just one, before or after this plugin. If your parser already uses attrs, keep that registration.

```js
import mdit from 'markdown-it'
import attrs from 'markdown-it-attrs'
import footnoteHere from '@peaceroad/markdown-it-footnote-here'

const md = mdit().use(attrs).use(footnoteHere)
```

To use the fork, change the `attrs` import to `@peaceroad/markdown-it-attrs`. Without attrs, the braces below stay in the note text.

```md
Body[^n]

[^n]: Note text {.detail}
    {.source}
```

Here `detail` belongs to the paragraph. The separate final line adds `source` to the note container (`aside.fn` or the endnote `li`). The attrs plugin chooses the target and filters the attributes before backlinks are inserted. Container IDs and roles are reserved so references keep working. Use a paragraph suffix for a custom paragraph ID.

**Double quotes in note text.** In `[^n]: 27" monitor {.detail}`, upstream `markdown-it-attrs` 5.0.1 leaves `{.detail}` visible. The fork `@peaceroad/markdown-it-attrs` 5.0.1-p7d.2 applies `class="detail"` to the paragraph and keeps `27" monitor` as the body. The same difference occurs in ordinary paragraphs.

### Spacing around note links

By default, `text_join` merges the spaces around generated links into the adjacent text. A renderer registered as `md.renderer.rules.footnote_space` keeps these spaces in separate tokens. The line comment modes of `@peaceroad/markdown-it-renderer-inline-text` 0.12.1 and later use this hook to keep labels and backlinks outside comments.

If an attribute-only paragraph contains just a backlink, it gets no extra space. An explicit space such as `&#32;` remains part of the body.

## Note grammar API

Integrations that need footnote-style markers without this plugin's document-scoped numbering, placement, IDs, backlinks, or HTML can import the browser-safe pure scanners directly:

```js
import {
  scanNoteDefinitionMarker,
  scanNoteReferenceMarker,
} from '@peaceroad/markdown-it-footnote-here/note-grammar.js'
```

Installing this package or importing this subpath does not activate the footnote plugin. The plugin is registered only when its default export is passed to `md.use(...)`. Companion plugins can therefore depend on these scanners while leaving ordinary footnotes unhandled or delegating them to another footnote plugin.

`scanNoteReferenceMarker(src, start, max)` recognizes `[^label]` beginning exactly at `start`. For example, `scanNoteReferenceMarker('See it: [^tn-1].', 8)` returns a fresh result object:

```js
{
  label: 'tn-1',
  start: 8,
  end: 15,
  labelStart: 10,
  labelEnd: 14,
}
```

`scanNoteDefinitionMarker(src, start, max)` recognizes `[^label]:` beginning exactly at `start`. For example, `scanNoteDefinitionMarker('[^tn-1]: text', 0)` returns:

```js
{
  label: 'tn-1',
  start: 0,
  markerEnd: 8,
  contentStart: 9,
  labelStart: 2,
  labelEnd: 6,
}
```

`src` must be a string, and `start` and a supplied `max` must be integers. `max` is an optional exclusive upper bound: the scanners inspect only the `[start, max)` range. It defaults to `src.length`, and larger values are clamped to `src.length`. Invalid arguments or ranges return `null`.

All offsets are UTF-16 code-unit offsets. `end` points immediately after a reference marker, `markerEnd` points immediately after the definition colon, and `contentStart` points after any following space/tab run. `labelEnd` and these other end positions are exclusive. The scanners return `null` for non-matches, do not mutate their arguments or parser state, and have no dependency on markdown-it, tokens, `env`, locales, renderers, or Node.js APIs. Each successful call returns a fresh object that callers should treat as immutable.

The scanners intentionally preserve this plugin's existing marker grammar:

- Labels are non-empty and end at the first `]`.
- Code units U+0000 through U+0020 are rejected inside labels. Other Unicode whitespace and control characters are not newly rejected by this API.
- Label escapes, case folding, Unicode normalization, and prefix interpretation are not performed.
- Definition markers require `:` immediately after `]`.
- `contentStart` skips only U+0020 SPACE and U+0009 TAB after the definition marker, within the supplied range.

These helpers only recognize marker boundaries. A consuming plugin remains responsible for rule ownership, definition bodies, scope, counters, IDs, backlinks, diagnostics, and output. No label prefix such as `tn-` or `table-` is reserved by this package.

## Install

```samp
npm install @peaceroad/markdown-it-footnote-here
```

## Options

- Breaking change: options are now grouped into `references`, `backlinks`, `endnotes`, and `duplicates`.
- Removed legacy keys now throw at plugin setup. This includes the old top-level keys such as `beforeSameBacklink`, `afterBacklink*`, `labelBra`, `labelKet`, `labelSupTag`, `backLabelBra`, `backLabelKet`, `endnotesPrefix`, `endnotesLabelPrefix`, `endnotesSection*`, `duplicateDefinition*`, `injectErrorStyle`, and the old shared `backlinks.content`, `backlinks.duplicateMarker`, `backlinks.trailingLabel`, `backlinks.ariaLabelPrefix`.
- `references` (object): controls how note references render in main text.
  - `footnote.prefix` / `endnote.prefix` precedes the number in the reference, the leading note label, and the trailing backlink's `aria-label`. Defaults are `''` for footnotes and `'E'` for endnotes.
  - `footnote.brackets.open` / `.close`, `endnote.brackets.open` / `.close`: visible brackets around note reference labels. Default: `'['` and `']'`.
  - `footnote.wrapInSup` / `endnote.wrapInSup`: whether that kind of note reference is wrapped in `<sup>`. Default: `false`.
- `backlinks` (object): controls labels and return links inside note bodies.
  - `footnote.position` / `endnote.position`: `'before' | 'after' | 'both' | 'none'` (defaults: footnotes `'before'`, endnotes `'after'`).
  - `footnote.duplicates` / `endnote.duplicates` controls repeated references to the same note. At each enabled position, `'all'` links to every occurrence and `'first'` links only to the first. Footnotes default to `'first'` and endnotes to `'all'`. Use `duplicates.policy` for repeated definitions.
  - `footnote.brackets.open` / `.close`, `endnote.brackets.open` / `.close`: visible brackets used for leading note labels/backlinks. Default: `'['` and `']'`.
  - `footnote.content` / `endnote.content`: trailing backlink content. Default: `'↩'`.
  - `footnote.duplicateMarker` / `endnote.duplicateMarker`: visible duplicate suffix style, `'alpha' | 'numeric'` (default: `'alpha'`).
  - `footnote.trailingLabel` / `endnote.trailingLabel` controls the visible suffix on trailing backlinks. With multiple references, `'marker'` shows the suffix when `position` is `'after'` or `'both'` and `duplicates` is `'all'`. Footnotes default to `'none'` and endnotes to `'marker'`.
  - `footnote.ariaLabelPrefix` / `endnote.ariaLabelPrefix`: prefix for trailing backlink `aria-label` values. Default: locale-aware auto. Built-in defaults are English `'Back to reference '` and Japanese `'元の参照に戻る '`.
  - Note: when `position` includes `before` and `duplicates` is `all`, duplicate references and leading backlinks use visible suffixes such as `a`, `b`, `c` (or `1`, `2`, `3` when `duplicateMarker: 'numeric'`).
  - Note: default endnotes use trailing backlinks with visible suffix markers, so repeated endnote references render return links such as `↩a`, `↩b`, `↩c`.
  - Note: `position: 'none'` still renders a non-link note label so the note number remains visible.
- `endnotes` (object): controls how endnotes are detected and where they are rendered.
  - `prefix`: prefix that marks a note as an endnote (default: `'en-'`). When empty, endnotes are disabled.
  - `section.id`: `id` attribute for the endnotes section wrapper; omitted when empty (default: `'endnotes'`).
  - `section.className`: `class` attribute for the endnotes section wrapper; omitted when empty (default: `''`).
  - `section.label`: used as `aria-label` when `section.useHeading` is `false`; used as heading text when `section.useHeading` is `true`. Default: locale-aware auto. Built-in defaults are English `'Notes'` and Japanese `'後注'`.
  - `section.useHeading`: if `true`, render a heading tag and omit `aria-label`. If `false` (default), omit the heading and set `aria-label` when provided.
  - `section.headingLevel`: heading level used when `section.useHeading` is `true`, limited to `1..6` (default: `2`).
- `duplicates` (object): controls duplicate note-definition handling.
  - `policy`: `'warn' | 'ignore' | 'strict'` (default: `'warn'`).
  - `'warn'`: keep first definition, mark note block with `footnote-error`, mark backlinks with `footnote-error-backlink`, and prepend `<span class="footnote-error-message">...</span>` in note content.
  - `'ignore'`: keep first definition and do not add warning classes/messages.
  - `'strict'`: throw an error on duplicate label.
  - `message`: warning text used when `policy` is `'warn'` (default: `'[Duplicate footnote label detected. Using the first definition.]'`).
  - `injectStyle`: if `true` and `policy` is `'warn'`, inject a `<style>` block once per document for `.footnote-error-message` and `.footnote-error-backlink` (includes `prefers-color-scheme` and `forced-colors` handling). Default: `false`.
- Example:

```js
const md = mdit().use(mditFootnoteHere, {
  references: {
    footnote: {
      brackets: { open: '[', close: ']' },
    },
    endnote: {
      prefix: 'E',
      brackets: { open: '[', close: ']' },
    },
  },
  backlinks: {
    footnote: { position: 'before', duplicates: 'first' },
    endnote: { position: 'after', duplicates: 'all', content: '↑', trailingLabel: 'marker' },
  },
  endnotes: {
    prefix: 'en-',
    section: { label: 'Notes', useHeading: true, headingLevel: 2 },
  },
  duplicates: {
    policy: 'warn',
  },
})
```

- Diagnostics: when duplicates are detected under `duplicates.policy: 'warn'`, details are collected in `env.footnoteHereDiagnostics.duplicateDefinitions`.
- Security note: option strings used in HTML output are escaped before rendering (labels, aria/id/class values, heading text, backlink content/message).
- Locale note: when `backlinks.<kind>.ariaLabelPrefix` or `endnotes.section.label` is `null` or `undefined`, the plugin uses built-in locale-aware defaults based on `env.locale`, `env.preferredLocales[0]`, compatibility fallbacks `env.lang`, `env.language`, `env.preferredLanguage`, `env.preferredLanguages[0]`, then English as the final fallback.
- Locale note: localized defaults are resolved during the full markdown-it parse/core pass. If the locale changes, call `md.render(src, env)` again or re-parse the source; `renderer.render(existingTokens, ...)` does not retroactively rewrite localized HTML tokens that were already generated during core transforms.
- Explicit strings always win over locale-aware defaults. Use `''` to omit the corresponding label. The plugin reads the document locale only if a rendered label needs a localized default.
- Unreferenced note-definition note: when a note definition has no matching reference, the note still renders its visible label, but backlink anchors are omitted so broken `href` targets are not emitted.
- `env.docId` note: if provided, it is URL-encoded and applied consistently to note/ref ids to keep links valid and safe. Ill-formed lone UTF-16 surrogates are replaced with U+FFFD before encoding instead of aborting the render.
- Reused-render note: repeated renders are stable because duplicate-reference suffixes are fixed during parse, and changing `env.docId` on a reused `env` object updates generated ids consistently.
- Renderer note: `footnote_ref` and `footnote_open` both resolve note target ids through renderer rule `footnote_anchor_name`, so custom note-anchor-name overrides keep reference `href` values and rendered note ids aligned.
- Renderer note: hosts may call render paths without a populated `env` (for example, inline-only renders). In that case, references render without count-based suffixes; pass a shared `env` during parse+render to keep counts consistent.
- Installation note: applying this plugin more than once to the same markdown-it instance is not supported and throws at setup time. Create a separate markdown-it instance for a different option set.
