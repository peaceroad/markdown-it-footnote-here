import { performance } from 'node:perf_hooks'
import MarkdownIt from 'markdown-it'
import footnotes from '../index.js'

const rounds = Math.max(20, Number(process.env.BENCH_ROUNDS || 200))
const warmups = Math.max(5, Number(process.env.BENCH_WARMUPS || 30))

const createCorpusBlock = (index) => {
  const base = index * 4 + 1
  return [
    `A[^${base}] B[^${base}] C[^en-${base}] D[^en-${base}]`,
    '',
    `[^${base}]: alpha`,
    `[^en-${base}]: omega`,
    '',
    `List[^${base + 1}]`,
    '',
    `[^${base + 1}]:`,
    '    - one',
    '    - two',
    '',
    `Fence[^${base + 2}][^${base + 2}]`,
    '',
    `[^${base + 2}]:`,
    '    ```js',
    '    console.log(1)',
    '    ```',
    '',
    `Mixed[^${base + 3}][^${base + 3}]`,
    '',
    `[^${base + 3}]: text`,
    '',
    '    > quote',
  ].join('\n')
}

const mixedCorpus = Array.from({ length: 30 }, (_, index) => createCorpusBlock(index)).join('\n\n')

const createBlockHeavyCorpus = (count) => {
  const refs = []
  const definitions = []
  for (let i = 1; i <= count; i++) {
    refs.push(`[^${i}]`)
    definitions.push(`[^${i}]:\n    - item ${i}\n    - item ${i}b`)
  }
  return `Refs ${refs.join(' ')}\n\n${definitions.join('\n\n')}`
}

const blockHeavyCorpus = createBlockHeavyCorpus(300)
const noNotesCorpus = Array.from({ length: 500 }, (_, index) => `Paragraph ${index}.`).join('\n\n')

const scenarios = [
  {
    name: 'no-notes',
    options: {},
    corpus: noNotesCorpus,
  },
  {
    name: 'default-mixed',
    options: {},
    corpus: mixedCorpus,
  },
  {
    name: 'split-featured',
    options: {
      backlinks: {
        footnote: { position: 'before', duplicates: 'first', duplicateMarker: 'numeric', trailingLabel: 'marker' },
        endnote: { position: 'after', duplicates: 'all', duplicateMarker: 'numeric', trailingLabel: 'marker' },
      },
    },
    corpus: mixedCorpus,
  },
  {
    name: 'block-heavy',
    options: {
      backlinks: {
        footnote: { position: 'both', duplicates: 'all' },
      },
    },
    corpus: blockHeavyCorpus,
  },
]

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

const measureScenario = ({ name, options, corpus }) => {
  const md = new MarkdownIt().use(footnotes, options)

  for (let i = 0; i < warmups; i++) {
    md.render(corpus, { docId: `warm-${i}` })
  }

  const samples = []
  for (let i = 0; i < rounds; i++) {
    const env = { docId: `doc-${i % 11}` }
    const start = performance.now()
    md.render(corpus, env)
    samples.push(performance.now() - start)
  }

  return {
    name,
    medianMs: Number(median(samples).toFixed(3)),
  }
}

const results = scenarios.map(measureScenario)

console.log(JSON.stringify({
  rounds,
  warmups,
  results,
}, null, 2))
