import assert from 'assert'
import {
  scanNoteDefinitionMarker,
  scanNoteReferenceMarker,
} from '../note-grammar.js'

assert.deepStrictEqual(
  scanNoteReferenceMarker('xx[^tn-1]yy', 2),
  {
    label: 'tn-1',
    start: 2,
    end: 9,
    labelStart: 4,
    labelEnd: 8,
  }
)

assert.deepStrictEqual(
  scanNoteDefinitionMarker('[^tn-1]: \ttext', 0),
  {
    label: 'tn-1',
    start: 0,
    markerEnd: 8,
    contentStart: 10,
    labelStart: 2,
    labelEnd: 6,
  }
)

assert.deepStrictEqual(
  scanNoteReferenceMarker('[^a]', 0, 100),
  {
    label: 'a',
    start: 0,
    end: 4,
    labelStart: 2,
    labelEnd: 3,
  }
)

assert.strictEqual(scanNoteReferenceMarker('[^a]', 0, 3), null)
assert.strictEqual(scanNoteDefinitionMarker('[^a]:', 0, 4), null)
assert.strictEqual(scanNoteReferenceMarker('[^]', 0), null)
assert.strictEqual(scanNoteDefinitionMarker('[^]:', 0), null)
assert.strictEqual(scanNoteReferenceMarker('[^a', 0), null)
assert.strictEqual(scanNoteDefinitionMarker('[^a]', 0), null)
assert.strictEqual(scanNoteReferenceMarker('text', 0), null)
assert.strictEqual(scanNoteReferenceMarker(null, 0), null)
assert.strictEqual(scanNoteDefinitionMarker(null, 0), null)
assert.strictEqual(scanNoteReferenceMarker('[^a]', '0'), null)
assert.strictEqual(scanNoteDefinitionMarker('[^a]:', '0'), null)
assert.strictEqual(scanNoteReferenceMarker('[^a]', 0, '4'), null)
assert.strictEqual(scanNoteDefinitionMarker('[^a]:', 0, '5'), null)
assert.strictEqual(scanNoteReferenceMarker('[^a]', -1), null)
assert.strictEqual(scanNoteReferenceMarker('[^a]', 4), null)
assert.strictEqual(scanNoteReferenceMarker('[^a]', 0, -1), null)
assert.strictEqual(scanNoteReferenceMarker('[^a]', 0, Number.POSITIVE_INFINITY), null)

for (const disallowed of ['\0', '\t', '\n', '\u001F', ' ']) {
  assert.strictEqual(scanNoteReferenceMarker(`[^a${disallowed}b]`, 0), null)
  assert.strictEqual(scanNoteDefinitionMarker(`[^a${disallowed}b]: text`, 0), null)
}

for (const allowed of ['\u007F', '\u0085', '\u00A0', '\u3000']) {
  const src = `[^a${allowed}b]`
  assert.strictEqual(scanNoteReferenceMarker(src, 0).label, `a${allowed}b`)
}

assert.strictEqual(scanNoteDefinitionMarker('[^a]: \ttext', 0).contentStart, 7)
assert.strictEqual(scanNoteDefinitionMarker('[^a]:\u00A0text', 0).contentStart, 5)
assert.strictEqual(scanNoteDefinitionMarker('[^a]:\u3000text', 0).contentStart, 5)

assert.deepStrictEqual(
  scanNoteReferenceMarker('[^a]b]', 0),
  {
    label: 'a',
    start: 0,
    end: 4,
    labelStart: 2,
    labelEnd: 3,
  }
)
assert.strictEqual(scanNoteReferenceMarker('[^a\\]b]', 0).label, 'a\\')
assert.strictEqual(scanNoteReferenceMarker('[^a]:', 0).end, 4)
assert.strictEqual(scanNoteDefinitionMarker('[^a]:', 0).contentStart, 5)
assert.notStrictEqual(scanNoteReferenceMarker('[^a]', 0), scanNoteReferenceMarker('[^a]', 0))

const loneSurrogateSource = '[^a\uD800b]'
assert.strictEqual(scanNoteReferenceMarker(loneSurrogateSource, 0).label, 'a\uD800b')
assert.strictEqual(loneSurrogateSource, '[^a\uD800b]')

console.log('Passed note grammar tests.')
