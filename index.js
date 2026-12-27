import { getLocaleMessages, resolveLocaleFromEnv } from './locales/index.js'
import { scanNoteDefinitionMarker, scanNoteReferenceMarker } from './note-grammar.js'

const ENDNOTE_DOM_PREFIX = 'en'
const FOOTNOTE_DOM_PREFIX = 'fn'
const DEFAULT_DUPLICATE_DEFINITION_MESSAGE = '[Duplicate footnote label detected. Using the first definition.]'
const PLUGIN_SENTINEL = Symbol.for('@peaceroad/markdown-it-footnote-here/installed')
const ERROR_STYLE_CONTENT = '<style>\n:root {\n  --footnote-error-text: #b42318;\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n    --footnote-error-text: #fca5a5;\n  }\n}\n.footnote-error-message {\n  color: var(--footnote-error-text);\n  font-weight: 600;\n  margin-right: 0.35em;\n}\n.footnote-error-backlink {\n  color: var(--footnote-error-text);\n  position: relative;\n}\n.footnote-error-backlink::before {\n  content: "";\n  position: absolute;\n  left: -0.35em;\n  top: 0.08em;\n  bottom: 0.08em;\n  width: 2px;\n  background: var(--footnote-error-text);\n  border-radius: 1px;\n}\n@media (forced-colors: active) {\n  .footnote-error-message,\n  .footnote-error-backlink {\n    color: CanvasText;\n  }\n  .footnote-error-backlink::before {\n    background: CanvasText;\n  }\n}\n</style>\n'
const ROOT_OPTION_KEYS = new Set(['references', 'backlinks', 'endnotes', 'duplicates'])
const NOTE_KIND_KEYS = new Set(['footnote', 'endnote'])
const REFERENCE_KIND_KEYS = new Set(['prefix', 'brackets', 'wrapInSup'])
const BACKLINK_KIND_KEYS = new Set(['position', 'duplicates', 'brackets', 'content', 'duplicateMarker', 'trailingLabel', 'ariaLabelPrefix'])
const BRACKET_KEYS = new Set(['open', 'close'])
const ENDNOTES_KEYS = new Set(['prefix', 'section'])
const ENDNOTE_SECTION_KEYS = new Set(['id', 'className', 'label', 'useHeading', 'headingLevel'])
const DUPLICATE_KEYS = new Set(['policy', 'message', 'injectStyle'])

const REMOVED_TOP_LEVEL_OPTION_HINTS = {
  beforeSameBacklink: 'Use backlinks.<kind>.position and backlinks.<kind>.duplicates.',
  afterBacklink: 'Use backlinks.<kind>.position.',
  afterBacklinkContent: 'Use backlinks.<kind>.content.',
  afterBacklinkWithNumber: 'Use backlinks.<kind>.trailingLabel.',
  afterBacklinkSuffixArabicNumerals: 'Use backlinks.<kind>.duplicateMarker.',
  afterBacklinkAriaLabelPrefix: 'Use backlinks.<kind>.ariaLabelPrefix.',
  afterBacklinkdAriaLabelPrefix: 'Use backlinks.<kind>.ariaLabelPrefix.',
  labelBra: 'Use references.<kind>.brackets.open.',
  labelKet: 'Use references.<kind>.brackets.close.',
  labelSupTag: 'Use references.<kind>.wrapInSup.',
  backLabelBra: 'Use backlinks.<kind>.brackets.open.',
  backLabelKet: 'Use backlinks.<kind>.brackets.close.',
  endnotesPrefix: 'Use endnotes.prefix.',
  endnotesLabelPrefix: 'Use references.endnote.prefix.',
  endnotesSectionId: 'Use endnotes.section.id.',
  endnotesSectionClass: 'Use endnotes.section.className.',
  endnotesSectionAriaLabel: 'Use endnotes.section.label.',
  endnotesUseHeading: 'Use endnotes.section.useHeading.',
  duplicateDefinitionPolicy: 'Use duplicates.policy.',
  duplicateDefinitionMessage: 'Use duplicates.message.',
  injectErrorStyle: 'Use duplicates.injectStyle.',
}

const REMOVED_BACKLINK_ROOT_OPTION_HINTS = {
  content: 'Use backlinks.footnote.content and backlinks.endnote.content.',
  duplicateMarker: 'Use backlinks.footnote.duplicateMarker and backlinks.endnote.duplicateMarker.',
  trailingLabel: 'Use backlinks.footnote.trailingLabel and backlinks.endnote.trailingLabel.',
  ariaLabelPrefix: 'Use backlinks.footnote.ariaLabelPrefix and backlinks.endnote.ariaLabelPrefix.',
}
const BACKLINK_DEFAULTS = {
  footnote: { position: 'before', duplicates: 'first', trailingLabel: 'none' },
  endnote: { position: 'after', duplicates: 'all', trailingLabel: 'marker' },
}

const getRefIdBase = (noteDomPrefix, docIdPart) => {
  if (!docIdPart) return `${noteDomPrefix}-ref`
  return `${noteDomPrefix}${docIdPart}ref`
}

const isEndnoteLabel = (label, endnotesPrefix) => {
  if (!endnotesPrefix) return false
  return label.startsWith(endnotesPrefix)
}

const ensureNotesEnv = (env, key) => {
  if (!env[key]) {
    env[key] = { length: 0, refs: {}, positions: [] }
  }
  return env[key]
}

const detachPluginEnv = (env) => {
  const snapshot = {
    footnotes: env.footnotes,
    endnotes: env.endnotes,
    diagnostics: env.footnoteHereDiagnostics,
  }
  delete env.footnotes
  delete env.endnotes
  delete env.footnoteHereDiagnostics
  return snapshot
}

const restorePluginEnv = (env, snapshot) => {
  if (snapshot.footnotes !== undefined) env.footnotes = snapshot.footnotes
  else delete env.footnotes
  if (snapshot.endnotes !== undefined) env.endnotes = snapshot.endnotes
  else delete env.endnotes
  if (snapshot.diagnostics !== undefined) env.footnoteHereDiagnostics = snapshot.diagnostics
  else delete env.footnoteHereDiagnostics
}

const EMPTY_OPTIONS = Object.freeze(Object.create(null))

const toOptionString = (value, fallback = '') => value == null ? fallback : String(value)

const localeOption = (obj, key) => Object.hasOwn(obj, key) ? toOptionString(obj[key], null) : null

const encodeUrlComponent = (value) => {
  try {
    return encodeURIComponent(value)
  } catch {
    // encodeURIComponent throws on lone UTF-16 surrogates. Replace only the
    // malformed code units so a caller-provided docId cannot abort rendering.
    let wellFormed = ''
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i)
      if (code >= 0xD800 && code <= 0xDBFF) {
        const next = value.charCodeAt(i + 1)
        if (next >= 0xDC00 && next <= 0xDFFF) {
          wellFormed += value[i] + value[++i]
        } else {
          wellFormed += '\uFFFD'
        }
      } else if (code >= 0xDC00 && code <= 0xDFFF) {
        wellFormed += '\uFFFD'
      } else {
        wellFormed += value[i]
      }
    }
    return encodeURIComponent(wellFormed)
  }
}

const normalizeDuplicateDefinitionPolicy = (policy) => {
  if (policy === 'ignore' || policy === 'warn' || policy === 'strict') return policy
  return 'warn'
}

const normalizeHeadingLevel = (value) => {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1 || n > 6) return 2
  return n
}

const readOptions = (value, path, allowedKeys, removedKeys) => {
  if (value == null) return EMPTY_OPTIONS
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`[markdown-it-footnote-here] Option "${path || 'options'}" must be an object.`)
  }
  // Removed keys take precedence over unknown keys, regardless of input order.
  let unknown
  for (const key of Object.keys(value)) {
    if (allowedKeys.has(key)) continue
    if (removedKeys && Object.hasOwn(removedKeys, key)) {
      const name = path ? `${path}.${key}` : key
      throw new Error(`[markdown-it-footnote-here] Option "${name}" has been removed. ${removedKeys[key]}`)
    }
    unknown ??= key
  }
  if (unknown !== undefined) {
    const name = path ? `${path}.${unknown}` : unknown
    throw new Error(`[markdown-it-footnote-here] Unknown option "${name}".`)
  }
  return value
}

const normalizeBrackets = (value, path) => {
  const obj = readOptions(value, path, BRACKET_KEYS)
  return {
    open: toOptionString(obj.open, '['),
    close: toOptionString(obj.close, ']'),
  }
}

const normalizeReferenceKind = (value, path, defaultPrefix) => {
  const obj = readOptions(value, path, REFERENCE_KIND_KEYS)
  return {
    prefix: toOptionString(obj.prefix, defaultPrefix),
    brackets: normalizeBrackets(obj.brackets, `${path}.brackets`),
    wrapInSup: obj.wrapInSup === true,
  }
}

const normalizeBacklinkKind = (value, kind) => {
  const path = `backlinks.${kind}`
  const defaults = BACKLINK_DEFAULTS[kind]
  const obj = readOptions(value, path, BACKLINK_KIND_KEYS)
  const { position, duplicates, trailingLabel } = obj
  return {
    position: ['before', 'after', 'both', 'none'].includes(position) ? position : defaults.position,
    duplicates: duplicates === 'all' || duplicates === 'first' ? duplicates : defaults.duplicates,
    brackets: normalizeBrackets(obj.brackets, `${path}.brackets`),
    content: toOptionString(obj.content, '↩'),
    duplicateMarker: obj.duplicateMarker === 'numeric' ? 'numeric' : 'alpha',
    trailingLabel: trailingLabel === 'marker' || trailingLabel === 'none' ? trailingLabel : defaults.trailingLabel,
    ariaLabelPrefix: localeOption(obj, 'ariaLabelPrefix'),
  }
}

const normalizeReferences = (value) => {
  const obj = readOptions(value, 'references', NOTE_KIND_KEYS)
  return {
    footnote: normalizeReferenceKind(obj.footnote, 'references.footnote', ''),
    endnote: normalizeReferenceKind(obj.endnote, 'references.endnote', 'E'),
  }
}

const normalizeBacklinks = (value) => {
  const obj = readOptions(value, 'backlinks', NOTE_KIND_KEYS, REMOVED_BACKLINK_ROOT_OPTION_HINTS)
  return {
    footnote: normalizeBacklinkKind(obj.footnote, 'footnote'),
    endnote: normalizeBacklinkKind(obj.endnote, 'endnote'),
  }
}

const normalizeEndnotes = (value) => {
  const obj = readOptions(value, 'endnotes', ENDNOTES_KEYS)
  const section = readOptions(obj.section, 'endnotes.section', ENDNOTE_SECTION_KEYS)
  return {
    prefix: toOptionString(obj.prefix, 'en-'),
    section: {
      id: toOptionString(section.id, 'endnotes'),
      className: toOptionString(section.className),
      label: localeOption(section, 'label'),
      useHeading: section.useHeading === true,
      headingLevel: normalizeHeadingLevel(section.headingLevel),
    },
  }
}

const normalizeDuplicates = (value) => {
  const obj = readOptions(value, 'duplicates', DUPLICATE_KEYS)
  return {
    policy: normalizeDuplicateDefinitionPolicy(obj.policy),
    message: toOptionString(obj.message, DEFAULT_DUPLICATE_DEFINITION_MESSAGE),
    injectStyle: obj.injectStyle === true,
  }
}

const normalizeOptions = (value) => {
  const option = readOptions(value, '', ROOT_OPTION_KEYS, REMOVED_TOP_LEVEL_OPTION_HINTS)
  return {
    references: normalizeReferences(option.references),
    backlinks: normalizeBacklinks(option.backlinks),
    endnotes: normalizeEndnotes(option.endnotes),
    duplicates: normalizeDuplicates(option.duplicates),
  }
}

const formatRefSuffix = (kind, index) => {
  const cache = kind.suffixCache
  if (cache[index]) return cache[index]

  let marker = ''
  if (kind.duplicateMarkerIsNumeric) {
    marker = String(index)
  } else {
    let n = index
    while (n > 0) {
      n--
      marker = String.fromCharCode(97 + (n % 26)) + marker
      n = Math.floor(n / 26)
    }
  }
  cache[index] = marker
  return marker
}

const buildKindRuntime = (kindName, options, escapeHtml, suffixCaches) => {
  const isEndnote = kindName === 'endnote'
  const noteDomPrefix = isEndnote ? ENDNOTE_DOM_PREFIX : FOOTNOTE_DOM_PREFIX
  const references = options.references[kindName]
  const backlinks = options.backlinks[kindName]
  const prefix = escapeHtml(references.prefix)
  const hasBefore = backlinks.position === 'before' || backlinks.position === 'both'
  const showAllBacklinks = backlinks.duplicates === 'all'

  return {
    isEndnote,
    notesEnvKey: isEndnote ? 'endnotes' : 'footnotes',
    noteDomPrefix,
    noteRefClass: `${noteDomPrefix}-noteref`,
    noteRefWrapperClass: `${noteDomPrefix}-noteref-wrapper`,
    noteBacklinkClass: `${noteDomPrefix}-backlink`,
    noteBacklinkErrorClass: `${noteDomPrefix}-backlink footnote-error-backlink`,
    noteLabelClass: `${noteDomPrefix}-label`,
    referencePrefix: prefix,
    referenceLabelStart: escapeHtml(references.brackets.open) + prefix,
    referenceLabelClose: escapeHtml(references.brackets.close),
    wrapReferenceInSup: references.wrapInSup,
    backlinkLabelStart: escapeHtml(backlinks.brackets.open) + prefix,
    backlinkLabelClose: escapeHtml(backlinks.brackets.close),
    backlinkContent: escapeHtml(backlinks.content),
    ariaLabelPrefix: backlinks.ariaLabelPrefix === null ? null : escapeHtml(backlinks.ariaLabelPrefix),
    suffixCache: suffixCaches[backlinks.duplicateMarker],
    duplicateMarkerIsNumeric: backlinks.duplicateMarker === 'numeric',
    showTrailingBacklinkMarker: backlinks.trailingLabel === 'marker',
    hasBefore,
    hasAfter: backlinks.position === 'after' || backlinks.position === 'both',
    showAllBacklinks,
    showDuplicateRefLabel: hasBefore && showAllBacklinks,
  }
}

const buildEndnotesSectionOpen = (section, sectionLabel, escapeHtml) => {
  const label = escapeHtml(sectionLabel)
  let html = '<section'
  if (!section.useHeading && label) html += ` aria-label="${label}"`
  if (section.id) html += ` id="${escapeHtml(section.id)}"`
  if (section.className) html += ` class="${escapeHtml(section.className)}"`
  html += ' role="doc-endnotes">\n'
  if (section.useHeading && label) {
    const tag = `h${section.headingLevel}`
    html += `<${tag}>${label}</${tag}>\n`
  }
  return html + '<ol>\n'
}

const getKindRuntime = (kinds, isEndnote) => {
  return isEndnote ? kinds.endnote : kinds.footnote
}

const insertNoteAnchor = (state, inline, anchor, spaceType, before) => {
  const children = inline.children ??= []
  // An attribute-only paragraph can retain a single empty text token.
  if (!children.length || (children.length === 1 && children[0].type === 'text' && children[0].content === '')) {
    children[0] = anchor
    return
  }
  const space = new state.Token(spaceType, '', 0)
  space.content = ' '
  space.level = inline.level
  if (before) children.unshift(anchor, space)
  else children.push(space, anchor)
}

const installRenderers = (rules, kinds, getDocIdPart, duplicateMessageHtml) => {
  const defaultAnchorName = (tokens, idx, docIdPart) => docIdPart + (tokens[idx].meta.id + 1)
  const render_footnote_anchor_name = (tokens, idx, _options, env) => defaultAnchorName(tokens, idx, getDocIdPart(env))
  rules.footnote_anchor_name = render_footnote_anchor_name

  const renderAnchorName = (tokens, idx, options, env, slf, docIdPart) => {
    const rule = slf?.rules?.footnote_anchor_name
    if (typeof rule === 'function' && rule !== render_footnote_anchor_name) {
      return rule(tokens, idx, options, env, slf)
    }
    return defaultAnchorName(tokens, idx, docIdPart ?? getDocIdPart(env))
  }

  rules.footnote_ref = function render_footnote_ref(tokens, idx, options, env, slf) {
    const token = tokens[idx]
    const kind = getKindRuntime(kinds, token.meta.isEndnote)
    const id = token.meta.id
    const n = id + 1
    const notes = env?.[kind.notesEnvKey]
    const docIdPart = getDocIdPart(env)
    const noteAnchorName = renderAnchorName(tokens, idx, options, env, slf, docIdPart)
    const refIdBase = getRefIdBase(kind.noteDomPrefix, docIdPart)
    const repeated = notes?.totalCounts?.[id] > 1
    const suffix = repeated ? '-' + formatRefSuffix(kind, token.meta.refOrdinal || 1) : ''
    const label = `${kind.referenceLabelStart}${n}${kind.showDuplicateRefLabel ? suffix : ''}${kind.referenceLabelClose}`
    let refHtml = `<a href="#${kind.noteDomPrefix}${noteAnchorName}" id="${refIdBase}${n}${suffix}" class="${kind.noteRefClass}" role="doc-noteref">${label}</a>`
    if (kind.wrapReferenceInSup) {
      refHtml = `<sup class="${kind.noteRefWrapperClass}">${refHtml}</sup>`
    }
    return refHtml
  }

  rules.footnote_open = function render_footnote_open(tokens, idx, options, env, slf) {
    const token = tokens[idx]
    const kind = getKindRuntime(kinds, token.meta.isEndnote)
    const id = renderAnchorName(tokens, idx, options, env, slf)
    const noteId = token.meta.id
    const notes = env?.[kind.notesEnvKey]
    const hasDuplicate = notes?.duplicateCounts?.[noteId] > 0
    const tag = kind.isEndnote ? 'li' : 'aside'
    const role = kind.isEndnote ? '' : ' role="doc-footnote"'
    let className = kind.isEndnote ? '' : kind.noteDomPrefix
    if (hasDuplicate) className += (className ? ' ' : '') + 'footnote-error'
    let extra = ''
    if (token.attrs?.length) {
      // Keep generated link targets stable. Render a copy so rendering the
      // same tokens again never appends classes or mutates delegated attrs.
      const attrs = []
      for (const pair of token.attrs) {
        const name = pair[0].toLowerCase()
        if (name === 'id' || name === 'role') continue
        if (name === 'class') className += (className ? ' ' : '') + pair[1]
        else attrs.push(pair)
      }
      if (className) attrs.unshift(['class', className])
      extra = slf.renderAttrs({ attrs })
    } else if (className) {
      extra = ` class="${className}"`
    }
    return `<${tag} id="${kind.noteDomPrefix}${id}"${extra}${role}>\n`
  }

  rules.footnote_close = function render_footnote_close(tokens, idx) {
    if (tokens[idx].meta.isEndnote) return '</li>\n'
    return '</aside>\n'
  }

  rules.footnote_anchor = function render_footnote_anchor(tokens, idx, _options, env) {
    const token = tokens[idx]
    const kind = getKindRuntime(kinds, token.meta.isEndnote)
    const idNum = token.meta.id
    const n = idNum + 1
    const hasDuplicate = !!token.meta.hasDuplicateDefinition
    const notes = env?.[kind.notesEnvKey]
    const count = notes?.totalCounts?.[idNum] || 0
    const labelStart = kind.backlinkLabelStart + n
    let html = ''

    if (!kind.hasBefore || !count) {
      html = `<span class="${kind.noteLabelClass}">${labelStart}${kind.backlinkLabelClose}</span>`
    } else {
      const target = getRefIdBase(kind.noteDomPrefix, getDocIdPart(env)) + n
      const backlinkClass = hasDuplicate ? kind.noteBacklinkErrorClass : kind.noteBacklinkClass
      const limit = kind.showAllBacklinks ? count : 1
      for (let i = 1; i <= limit; i++) {
        const suffix = count > 1 ? '-' + formatRefSuffix(kind, i) : ''
        const label = labelStart + (kind.showAllBacklinks ? suffix : '') + kind.backlinkLabelClose
        html += `<a href="#${target}${suffix}" class="${backlinkClass}" role="doc-backlink">${label}</a>`
      }
    }
    return hasDuplicate ? `${html} ${duplicateMessageHtml}` : html
  }
}

const createAfterBackLinkToken = (state, count, n, kind, hasDuplicate, getDocIdPart, ariaPrefix) => {
  const target = getRefIdBase(kind.noteDomPrefix, getDocIdPart(state.env)) + n
  const backlinkClass = hasDuplicate ? kind.noteBacklinkErrorClass : kind.noteBacklinkClass
  const showAll = count > 1 && kind.showAllBacklinks
  const limit = showAll ? count : 1
  let html = ''

  for (let i = 1; i <= limit; i++) {
    const marker = count > 1 ? formatRefSuffix(kind, i) : ''
    const suffix = marker ? '-' + marker : ''
    html += `<a href="#${target}${suffix}" class="${backlinkClass}" role="doc-backlink"`
    if (ariaPrefix) {
      html += ` aria-label="${ariaPrefix}${kind.referencePrefix}${n}${showAll ? suffix : ''}"`
    }
    html += `>${kind.backlinkContent}`
    if (showAll && kind.showTrailingBacklinkMarker) html += `<sup>${marker}</sup>`
    html += '</a>'
  }

  const token = new state.Token('html_inline', '', 0)
  token.content = html
  return token
}

const copyNoteMap = (tokens, start, end, fromStart) => {
  const step = fromStart ? 1 : -1
  for (let i = fromStart ? start : end - 1; i >= start && i < end; i += step) {
    const map = tokens[i]?.map
    if (map) return [map[0], map[1]]
  }
  return null
}

const createInlineParagraphTokens = (state, paragraphLevel, map, children) => {
  const paragraphOpen = new state.Token('paragraph_open', 'p', 1)
  paragraphOpen.block = true
  paragraphOpen.level = paragraphLevel
  if (map) paragraphOpen.map = map

  const inline = new state.Token('inline', '', 0)
  inline.block = true
  inline.level = paragraphLevel + 1
  inline.content = ''
  inline.children = children
  if (map) inline.map = map

  const paragraphClose = new state.Token('paragraph_close', 'p', -1)
  paragraphClose.block = true
  paragraphClose.level = paragraphLevel

  return [paragraphOpen, inline, paragraphClose]
}

const applyTokenInsertions = (tokens, insertions, insertedCount) => {
  // One splice shifts the tail once, including when both paragraphs of
  // an empty note share this insertion point.
  if (insertions.size === 1) {
    const [index, inserted] = insertions.entries().next().value
    tokens.splice(index, 0, ...inserted)
    return
  }

  let read = tokens.length
  let write = read + insertedCount
  tokens.length = write

  // All insertions precede an existing token. Stop at the first insertion
  // in source order so the unchanged prefix is neither read nor rewritten.
  while (read > 0 && write > read) {
    tokens[--write] = tokens[--read]
    const inserted = insertions.get(read)
    if (!inserted) continue
    for (let j = inserted.length - 1; j >= 0; j--) {
      tokens[--write] = inserted[j]
    }
  }
}

const footnote_plugin = (md, option) => {
  if (md[PLUGIN_SENTINEL]) {
    throw new Error('[markdown-it-footnote-here] Plugin is already installed on this markdown-it instance. Create a new markdown-it instance for different options.')
  }
  const options = normalizeOptions(option)
  Object.defineProperty(md, PLUGIN_SENTINEL, { value: true })
  const { escapeHtml } = md.utils
  const duplicateMessageHtml = `<span class="footnote-error-message">${escapeHtml(options.duplicates.message)}</span>`
  const suffixCaches = { alpha: [''], numeric: [''] }
  const kinds = {
    footnote: buildKindRuntime('footnote', options, escapeHtml, suffixCaches),
    endnote: buildKindRuntime('endnote', options, escapeHtml, suffixCaches),
  }
  const duplicatePolicy = options.duplicates.policy
  const duplicateWarnEnabled = duplicatePolicy === 'warn'
  const duplicateStrictEnabled = duplicatePolicy === 'strict'
  const injectDuplicateStyle = duplicateWarnEnabled && options.duplicates.injectStyle
  const endnotesPrefix = options.endnotes.prefix
  const section = options.endnotes.section
  const fixedSection = section.label === null ? null : { sectionLabel: section.label }
  const localeRuntimeStateKey = Symbol('footnoteHereLocaleRuntime')
  const localeRuntimeCache = new Map()
  let lastDocIdRaw = ''
  let lastDocIdValue = ''
  const getDocIdPart = (env) => {
    const raw = env?.docId
    if (typeof raw !== 'string' || !raw) return ''
    if (raw === lastDocIdRaw) return lastDocIdValue
    lastDocIdRaw = raw
    lastDocIdValue = `-${encodeUrlComponent(raw)}-`
    return lastDocIdValue
  }

  const getLocaleRuntime = (state) => {
    const stateCached = state[localeRuntimeStateKey]
    if (stateCached) return stateCached
    const locale = resolveLocaleFromEnv(state.env)
    let runtime = localeRuntimeCache.get(locale)
    if (!runtime) {
      const messages = getLocaleMessages(locale)
      runtime = {
        footnotes: escapeHtml(messages.backlinks.footnote.ariaLabelPrefix),
        endnotes: escapeHtml(messages.backlinks.endnote.ariaLabelPrefix),
        sectionLabel: messages.endnotes.section.label,
      }
      localeRuntimeCache.set(locale, runtime)
    }
    state[localeRuntimeStateKey] = runtime
    return runtime
  }

  installRenderers(md.renderer.rules, kinds, getDocIdPart, duplicateMessageHtml)

  // Reset plugin-owned env state for each parse to avoid cross-render leaks.
  const footnote_reset = (state) => {
    if (!state.env) {
      state.env = {}
      return
    }
    if (state.env.footnotes) delete state.env.footnotes
    if (state.env.endnotes) delete state.env.endnotes
    if (state.env.footnoteHereDiagnostics) delete state.env.footnoteHereDiagnostics
  }

  const registerDuplicateDefinition = (state, notes, id, label, isEndnote, line) => {
    notes.duplicateCounts = notes.duplicateCounts || []
    notes.duplicateCounts[id] = (notes.duplicateCounts[id] || 0) + 1

    if (!state.env.footnoteHereDiagnostics) {
      state.env.footnoteHereDiagnostics = { duplicateDefinitions: [] }
    }
    state.env.footnoteHereDiagnostics.duplicateDefinitions.push({
      label,
      isEndnote,
      line: line + 1,
      noteId: id,
    })
  }

  // Process footnote block definition
  const footnote_def = (state, startLine, endLine, silent) => {
    const bMarks = state.bMarks, tShift = state.tShift, eMarks = state.eMarks, src = state.src
    const start = bMarks[startLine] + tShift[startLine]
    const max = eMarks[startLine]

    const definition = scanNoteDefinitionMarker(src, start, max)
    if (!definition) return false

    const { label, markerEnd, contentStart } = definition

    if (silent) return true

    const isEndnote = isEndnoteLabel(label, endnotesPrefix)
    const fn = ensureNotesEnv(state.env, isEndnote ? 'endnotes' : 'footnotes')
    const refKey = ':' + label
    const existingId = fn.refs[refKey]
    const isDuplicate = existingId !== undefined
    const id = isDuplicate ? existingId : fn.length++
    if (!isDuplicate) {
      fn.refs[refKey] = id
    } else {
      if (duplicateStrictEnabled) {
        throw new Error(`[markdown-it-footnote-here] Duplicate footnote label "${label}" at line ${startLine + 1}.`)
      }
      if (duplicateWarnEnabled) {
        registerDuplicateDefinition(state, fn, id, label, isEndnote, startLine)
      }
    }

    // Tokenizing is still required to advance state.line, but definitions
    // nested inside an ignored duplicate body must not leak into env.
    const duplicateEnvSnapshot = isDuplicate ? detachPluginEnv(state.env) : null
    const tokenStart = state.tokens.length
    let openToken = null
    if (!isDuplicate) {
      openToken = new state.Token('footnote_open', '', 1)
      openToken.meta = { id, isEndnote, closeIndex: -1 }
      openToken.level = state.level++
      state.tokens.push(openToken)
      fn.positions.push(state.tokens.length - 1)
    }

    const oldBMark = bMarks[startLine]
    const oldTShift = tShift[startLine]
    const oldSCount = state.sCount[startLine]
    const oldParentType = state.parentType

    const initial = oldSCount + markerEnd - start
    let offset = initial

    for (let whitespacePos = markerEnd; whitespacePos < contentStart; whitespacePos++) {
      if (src.charCodeAt(whitespacePos) === 0x09) {
        offset += 4 - offset % 4
      } else {
        offset++
      }
    }

    state.tShift[startLine] = contentStart - markerEnd
    state.sCount[startLine] = offset - initial

    state.bMarks[startLine] = markerEnd
    state.blkIndent += 4
    state.parentType = 'footnote'

    if (state.sCount[startLine] < state.blkIndent) {
      state.sCount[startLine] += state.blkIndent
    }

    state.md.block.tokenize(state, startLine, endLine)
    if (openToken) {
      openToken.map = [startLine, state.line]
    }

    state.parentType = oldParentType
    state.blkIndent -= 4
    state.tShift[startLine] = oldTShift
    state.sCount[startLine] = oldSCount
    state.bMarks[startLine] = oldBMark

    if (!isDuplicate) {
      const closeToken = new state.Token('footnote_close', '', -1)
      closeToken.level = --state.level
      closeToken.meta = { isEndnote }
      state.tokens.push(closeToken)
      openToken.meta.closeIndex = state.tokens.length - 1
    } else {
      state.tokens.length = tokenStart
      restorePluginEnv(state.env, duplicateEnvSnapshot)
    }

    return true
  }

  // Process footnote references ([^...])
  const footnote_ref = (state, silent) => {
    const src = state.src
    const start = state.pos
    const posMax = state.posMax
    if (src.charCodeAt(start) !== 0x5B/* [ */ ||
        start + 3 >= posMax || // - "[^x]"
        src.charCodeAt(start + 1) !== 0x5E/* ^ */) {
      return false
    }
    const env = state.env
    if (!env || (!env.footnotes && !env.endnotes)) return false

    const reference = scanNoteReferenceMarker(src, start, posMax)
    if (!reference) return false
    const { label, end: pos } = reference
    const isEndnote = isEndnoteLabel(label, endnotesPrefix)
    const key = ':' + label
    const fn = env[isEndnote ? 'endnotes' : 'footnotes']
    const id = fn?.refs?.[key]
    if (id === undefined) return false
    if (!silent) {
      const totalCounts = fn.totalCounts || (fn.totalCounts = [])
      const refOrdinal = (totalCounts[id] || 0) + 1
      totalCounts[id] = refOrdinal

      const token = state.push('footnote_ref', '', 0)
      token.meta = { id, isEndnote, refOrdinal }
    }

    state.pos = pos
    return true
  }

  // markdown-it parses alt text in a separate inline state with the same env.
  // Images render no anchors. Undo their counts before parsing the next block,
  // and shift only the later visible references in this inline state.
  const labelsByNotes = new WeakMap()
  const footnote_image_alt = (state) => {
    const env = state.env
    if ((!env?.footnotes?.totalCounts && !env?.endnotes?.totalCounts) || !state.src.includes('![')) return

    let removed
    for (const token of state.tokens) {
      if (token.type === 'image' && token.children) {
        for (const child of token.children) {
          if (child.type !== 'footnote_ref') continue
          const { id, isEndnote } = child.meta
          const key = isEndnote ? 'endnotes' : 'footnotes'
          const notes = env[key]
          let labels = labelsByNotes.get(notes)
          if (!labels) {
            labels = []
            for (const ref of Object.keys(notes.refs)) labels[notes.refs[ref]] = ref.slice(1)
            labelsByNotes.set(notes, labels)
          }
          child.type = 'text'
          child.content = `[^${labels[id]}]`
          child.meta = null
          notes.totalCounts[id]--
          removed ??= { footnotes: [], endnotes: [] }
          removed[key][id] = (removed[key][id] || 0) + 1
        }
      } else if (removed && token.type === 'footnote_ref') {
        const { id, isEndnote } = token.meta
        token.meta.refOrdinal -= removed[isEndnote ? 'endnotes' : 'footnotes'][id] || 0
      }
    }
  }

  const footnote_anchor = (state) => {
    if (!state.env.footnotes && !state.env.endnotes) return
    const tokens = state.tokens
    const noteRanges = []

    const collectIndexedRanges = (notes, isEndnote) => {
      if (!notes) return true
      const positions = notes.positions
      if (!positions || positions.length !== notes.length) return false
      for (let i = 0; i < positions.length; i++) {
        const posOpen = positions[i]
        const noteOpen = tokens[posOpen]
        const posClose = noteOpen?.meta?.closeIndex
        const noteClose = tokens[posClose]
        if (!Number.isInteger(posOpen) || !Number.isInteger(posClose) || posClose <= posOpen ||
            noteOpen?.type !== 'footnote_open' || noteOpen.meta.id !== i ||
            noteOpen.meta.isEndnote !== isEndnote ||
            noteClose?.type !== 'footnote_close' || noteClose.meta?.isEndnote !== isEndnote) {
          return false
        }
        noteRanges.push({ posOpen, posClose, noteOpen })
      }
      return true
    }

    // Parse-time indexes are the fast path. If an earlier core rule shifted the
    // stream, discard them and derive balanced ranges from the current tokens.
    if (!collectIndexedRanges(state.env.footnotes, false) || !collectIndexedRanges(state.env.endnotes, true)) {
      noteRanges.length = 0
      const rangeStack = []
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i]
        if (token.type === 'footnote_open' && token.meta) {
          rangeStack.push({ posOpen: i, noteOpen: token })
        } else if (token.type === 'footnote_close' && token.meta) {
          const range = rangeStack.pop()
          if (!range || range.noteOpen.meta.isEndnote !== token.meta.isEndnote) return
          range.posClose = i
          noteRanges.push(range)
        }
      }
      if (rangeStack.length > 0) return
    }

    let insertions = null
    let insertedCount = 0
    const scheduleParagraph = (range, anchor, before) => {
      const { posOpen, posClose, noteOpen } = range
      const index = before ? posOpen + 1 : posClose
      const map = copyNoteMap(tokens, posOpen, posClose, before)
      const inserted = createInlineParagraphTokens(state, noteOpen.level + 1, map, [anchor])
      if (!insertions) insertions = new Map()
      const existing = insertions.get(index)
      if (existing) existing.push(...inserted)
      else insertions.set(index, inserted)
      insertedCount += inserted.length
    }

    // Read the renderer once per parse so either installation order works.
    const spaceType = typeof state.md.renderer.rules.footnote_space === 'function' ? 'footnote_space' : 'text'
    for (let i = 0; i < noteRanges.length; i++) {
      const range = noteRanges[i]
      const { posOpen, posClose, noteOpen } = range
      const kind = getKindRuntime(kinds, noteOpen.meta.isEndnote)
      const notes = state.env[kind.notesEnvKey]
      const id = noteOpen.meta.id
      const counts = notes?.totalCounts?.[id] || 0
      const duplicateDef = notes?.duplicateCounts?.[id] > 0

      const leadingAnchor = new state.Token('footnote_anchor', '', 0)
      leadingAnchor.meta = { id, isEndnote: kind.isEndnote, hasDuplicateDefinition: duplicateDef }

      const first = tokens[posOpen + 2]
      if (tokens[posOpen + 1]?.type === 'paragraph_open' && first?.type === 'inline') {
        insertNoteAnchor(state, first, leadingAnchor, spaceType, true)
      } else {
        scheduleParagraph(range, leadingAnchor, true)
      }

      if (kind.hasAfter && counts > 0) {
        const trailingAnchor = createAfterBackLinkToken(
          state,
          counts,
          id + 1,
          kind,
          duplicateDef,
          getDocIdPart,
          kind.ariaLabelPrefix ?? getLocaleRuntime(state)[kind.notesEnvKey]
        )

        const last = tokens[posClose - 2]
        if (tokens[posClose - 3]?.type === 'paragraph_open' && last?.type === 'inline' &&
            tokens[posClose - 1]?.type === 'paragraph_close') {
          insertNoteAnchor(state, last, trailingAnchor, spaceType, false)
        } else {
          scheduleParagraph(range, trailingAnchor, false)
        }
      }
    }

    if (insertions) applyTokenInsertions(tokens, insertions, insertedCount)
  }

  const inject_error_style = (state) => {
    if (!injectDuplicateStyle) return
    const diagnostics = state.env.footnoteHereDiagnostics
    if (!diagnostics || diagnostics.duplicateDefinitions.length === 0) return

    const token = new state.Token('html_block', '', 0)
    token.content = ERROR_STYLE_CONTENT
    state.tokens.unshift(token)
  }

  const move_endnotes_to_section = (state) => {
    if (!endnotesPrefix) return
    const endnotes = state.env.endnotes
    if (!endnotes || endnotes.length === 0) return

    const tokens = state.tokens
    const endnoteBlocks = new Array(endnotes.length)
    const noteKindStack = []
    const parents = []
    const ranges = []
    let block
    let blockCount = 0

    // Collect while validating. Each outer range is removed once, even if
    // it contains nested endnotes that need their own entries in the list.
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]
      if (token.type === 'footnote_open') {
        if (!token.meta) return
        const isEndnote = !!token.meta.isEndnote
        noteKindStack.push(isEndnote)
        if (isEndnote) {
          const id = token.meta.id
          if (!Number.isInteger(id) || id < 0 || id >= endnotes.length || endnoteBlocks[id]) return
          if (block) parents.push(block)
          else ranges.push(i)
          block = [token]
          endnoteBlocks[id] = block
          blockCount++
          continue
        }
      }
      if (block) block.push(token)
      if (token.type === 'footnote_close') {
        if (!token.meta || noteKindStack.pop() !== !!token.meta.isEndnote) return
        if (token.meta.isEndnote) {
          block = parents.length ? parents.pop() : null
          if (!block) ranges.push(i + 1)
        }
      }
    }
    if (noteKindStack.length !== 0 || blockCount !== endnotes.length) return

    // Only a rendered automatic label needs the document locale. Cache the
    // markup, while keeping each document's token objects independent.
    const labels = fixedSection ?? getLocaleRuntime(state)
    labels.sectionOpen ??= buildEndnotesSectionOpen(section, labels.sectionLabel, escapeHtml)
    const sectionOpen = new state.Token('html_block', '', 0)
    sectionOpen.content = labels.sectionOpen

    const sectionClose = new state.Token('html_block', '', 0)
    sectionClose.content = '</ol>\n</section>\n'

    // Compact only the gaps after the first endnote, preserving array identity.
    let write = ranges[0]
    for (let i = 1; i < ranges.length; i += 2) {
      const end = ranges[i + 1] ?? tokens.length
      for (let j = ranges[i]; j < end; j++) tokens[write++] = tokens[j]
    }
    tokens[write++] = sectionOpen
    for (let i = 0; i < endnoteBlocks.length; i++) {
      const items = endnoteBlocks[i]
      for (let j = 0; j < items.length; j++) tokens[write++] = items[j]
    }
    tokens[write] = sectionClose
  }

  md.core.ruler.before('block', 'footnote_reset', footnote_reset)
  md.block.ruler.before('reference', 'footnote_def', footnote_def, { alt: [ 'paragraph', 'reference' ] })
  md.inline.ruler.after('image', 'footnote_ref', footnote_ref)
  md.inline.ruler2.push('footnote_image_alt', footnote_image_alt)
  // Leave paragraph ends intact for curly_attributes (before linkify)
  // regardless of which plugin was installed first.
  md.core.ruler.after('linkify', 'footnote_anchor', footnote_anchor)
  md.core.ruler.after('footnote_anchor', 'footnote_error_style', inject_error_style)
  md.core.ruler.after('footnote_error_style', 'endnotes_move', move_endnotes_to_section)
}

export default footnote_plugin
