const OPEN_BRACKET = 0x5B
const CARET = 0x5E
const CLOSE_BRACKET = 0x5D
const COLON = 0x3A
const TAB = 0x09
const SPACE = 0x20

const normalizeLimit = (src, start, max) => {
  if (typeof src !== 'string' || !Number.isInteger(start)) return -1

  let limit
  if (max === undefined) {
    limit = src.length
  } else {
    if (!Number.isInteger(max)) return -1
    limit = Math.min(max, src.length)
  }

  if (start < 0 || start >= limit) return -1
  return limit
}

const scanLabelEnd = (src, start, max) => {
  for (let i = start; i < max; i++) {
    const ch = src.charCodeAt(i)
    if (ch === CLOSE_BRACKET) return i
    if (ch <= SPACE) return -1
  }
  return -1
}

export const scanNoteReferenceMarker = (src, start, max) => {
  const limit = normalizeLimit(src, start, max)
  if (limit < 0 || start + 4 > limit) return null
  if (src.charCodeAt(start) !== OPEN_BRACKET || src.charCodeAt(start + 1) !== CARET) return null

  const labelStart = start + 2
  const labelEnd = scanLabelEnd(src, labelStart, limit)
  if (labelEnd <= labelStart) return null

  return {
    label: src.slice(labelStart, labelEnd),
    start,
    end: labelEnd + 1,
    labelStart,
    labelEnd,
  }
}

export const scanNoteDefinitionMarker = (src, start, max) => {
  const limit = normalizeLimit(src, start, max)
  if (limit < 0 || start + 5 > limit) return null
  if (src.charCodeAt(start) !== OPEN_BRACKET || src.charCodeAt(start + 1) !== CARET) return null

  const labelStart = start + 2
  const labelEnd = scanLabelEnd(src, labelStart, limit)
  if (labelEnd <= labelStart || labelEnd + 1 >= limit || src.charCodeAt(labelEnd + 1) !== COLON) {
    return null
  }

  const markerEnd = labelEnd + 2
  let contentStart = markerEnd
  while (contentStart < limit) {
    const ch = src.charCodeAt(contentStart)
    if (ch !== SPACE && ch !== TAB) break
    contentStart++
  }

  return {
    label: src.slice(labelStart, labelEnd),
    start,
    markerEnd,
    contentStart,
    labelStart,
    labelEnd,
  }
}
