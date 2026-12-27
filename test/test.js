import fs from 'fs'
import assert from 'assert'
import mdit from 'markdown-it'
import footnotes from '../index.js'
import upstreamAttrs from 'markdown-it-attrs'
import peaceroadAttrs from '@peaceroad/markdown-it-attrs'

const createMd = (option) => mdit().use(footnotes, option)

const md = createMd()
const mdBacklinksAfterAll = createMd({
  backlinks: {
    footnote: { position: 'after', duplicates: 'all' },
    endnote: { position: 'after', duplicates: 'all' },
  },
})
const mdBacklinksBeforeAll = createMd({
  backlinks: {
    footnote: { position: 'before', duplicates: 'all' },
    endnote: { position: 'before', duplicates: 'all' },
  },
})
const mdBacklinksBeforeAllNumeric = createMd({
  backlinks: {
    footnote: { position: 'before', duplicates: 'all', duplicateMarker: 'numeric' },
    endnote: { position: 'before', duplicates: 'all', duplicateMarker: 'numeric' },
  },
})
const mdBacklinkOptions = createMd({
  backlinks: {
    footnote: { position: 'after', duplicates: 'all', content: 'BACK', trailingLabel: 'marker', duplicateMarker: 'numeric', ariaLabelPrefix: 'Go to ' },
    endnote: { position: 'after', duplicates: 'all', content: 'BACK', trailingLabel: 'marker', duplicateMarker: 'numeric', ariaLabelPrefix: 'Go to ' },
  },
})
const mdLabelOptions = createMd({
  references: {
    footnote: { brackets: { open: '(', close: ')' }, wrapInSup: true },
    endnote: { brackets: { open: '(', close: ')' }, wrapInSup: true },
  },
  backlinks: {
    footnote: { brackets: { open: '{', close: '}' } },
    endnote: { brackets: { open: '{', close: '}' } },
  },
})
const mdDuplicateIgnore = createMd({ duplicates: { policy: 'ignore' } })
const mdDuplicateStyleInjected = createMd({ duplicates: { injectStyle: true } })
const mdEndnoteCustomLabel = createMd({ references: { endnote: { prefix: 'X' } } })
const mdEndnoteCustomPrefix = createMd({ endnotes: { prefix: 'n-' } })
const mdEndnoteHeading = createMd({
  endnotes: {
    section: {
      useHeading: true,
      className: 'endnotes',
    },
  },
})
const mdEndnoteHeadingCustom = createMd({
  endnotes: {
    section: {
      id: '',
      className: '',
      label: 'Custom Heading',
      useHeading: true,
      headingLevel: 3,
    },
  },
})
const mdEndnoteSectionAttrs = createMd({
  endnotes: {
    section: {
      id: '',
      className: 'notes-list',
      label: 'Custom Notes',
    },
  },
})
const mdEndnoteDisabled = createMd({ endnotes: { prefix: '' } })

const fixtures = [
  ['examples.txt', md],
  ['examples-backlinks-after-all.txt', mdBacklinksAfterAll],
  ['examples-backlinks-after-all-options.txt', mdBacklinkOptions],
  ['examples-backlinks-before-all.txt', mdBacklinksBeforeAll],
  ['examples-backlinks-before-all-numeric.txt', mdBacklinksBeforeAllNumeric],
  ['examples-label-options.txt', mdLabelOptions],
  ['examples-footnotes-duplicate.txt', md],
  ['examples-footnotes-duplicate-ignore.txt', mdDuplicateIgnore],
  ['examples-duplicate-style-injected.txt', mdDuplicateStyleInjected],
  ['examples-endnotes.txt', md],
  ['examples-endnotes-prefix-options.txt', mdEndnoteCustomPrefix],
  ['examples-endnotes-custom-prefix.txt', mdEndnoteCustomLabel],
  ['examples-endnotes-heading.txt', mdEndnoteHeading],
  ['examples-endnotes-heading-custom.txt', mdEndnoteHeadingCustom],
  ['examples-endnotes-section-options.txt', mdEndnoteSectionAttrs],
  ['examples-endnotes-mixed.txt', md],
  ['examples-endnotes-duplicate.txt', md],
  ['examples-endnotes-disabled.txt', mdEndnoteDisabled],
  ['examples-backlinks-split.txt', md],
]

const runFixture = (name, mdInstance) => {
  const source = fs.readFileSync(new URL(name, import.meta.url), 'utf8').replace(/\r\n?/g, '\n').trim()
  const cases = source.split(/\n*\[Markdown\]\n/).slice(1)
  assert.ok(cases.length, `No Markdown cases in ${name}`)
  for (const [index, example] of cases.entries()) {
    const parts = example.split(/\n+\[HTML[^\]]*\]\n/)
    const label = `${name} #${index + 1}`
    assert.strictEqual(parts.length, 2, `Missing or repeated HTML block in ${label}`)
    assert.strictEqual(mdInstance.render(parts[0]), parts[1] + '\n', label)
  }
  console.log(`Passed ${name} (${cases.length})`)
}

const runDirectTests = () => {
  let pass = true
  console.log('===========================================================')
  console.log('direct assertions')

  const check = (name, assertions) => {
    try {
      assertions()
      console.log(`Test: ${name} >>>`)
    } catch (error) {
      pass = false
      console.error(`Test: ${name} >>> failed`, error)
    }
  }

  check('locale-lookup', () => {
    const source = 'A[^en-a]\n\n[^en-a]: note\n'
    const fallback = md.render(source, { locale: 'constructor', preferredLocales: ['ja'] })
    assert.ok(fallback.includes('aria-label="後注"'))
    assert.ok(fallback.includes('aria-label="元の参照に戻る E1"'))
    let reads = 0
    const env = {
      get locale() { reads++; return 'ja_JP' },
      get preferredLocales() { throw new Error('Unexpected locale fallback') },
    }
    md.render('A[^a]\n\n[^a]: note\n', env)
    assert.strictEqual(reads, 0)
    md.render(source + '[^en-b]: more\n', env)
    assert.strictEqual(reads, 1)
    md.render(source, env)
    assert.strictEqual(reads, 2)
  })

  check('locale-only-for-active-defaults', () => {
    const env = { get locale() { throw new Error('No automatic label requested') } }
    const fixed = createMd({
      backlinks: {
        footnote: { position: 'both', ariaLabelPrefix: '' },
        endnote: { ariaLabelPrefix: 'Go & ' },
      },
      endnotes: { section: { label: '<Notes>', useHeading: true } },
    })
    const html = fixed.render('A[^a] [^en-b]\n\n[^a]: foot\n[^en-b]: end', env)
    assert.ok(html.includes('<h2>&lt;Notes&gt;</h2>'))
    assert.deepStrictEqual(html.match(/aria-label="[^"]*"/g), ['aria-label="Go &amp; E1"'])

    const mixed = createMd({
      backlinks: { footnote: { position: 'after', ariaLabelPrefix: 'Return ' } },
      endnotes: { section: { label: '' } },
    })
    // An unused automatic endnote prefix must not force a locale lookup.
    const orphan = mixed.render('A[^a]\n\n[^a]: foot\n[^en-b]: orphan', env)
    assert.ok(orphan.includes('aria-label="Return 1"'))
    assert.ok(orphan.includes('<section id="endnotes" role="doc-endnotes">'))
    const auto = mixed.render('A[^en-b]\n\n[^en-b]: end', { locale: 'ja' })
    assert.ok(auto.includes('aria-label="元の参照に戻る E1"'))
  })

  check('reference-and-backlink-combinations', () => {
    const refs = { prefix: 'N', brackets: { open: '(', close: ')' }, wrapInSup: true }
    const source = 'A[^x][^x] B[^n-y][^n-y]\n\n[^x]: foot\n[^n-y]: end'
    for (const [position, before, after] of [
      ['none', false, false], ['before', true, false], ['after', false, true], ['both', true, true],
    ]) {
      for (const duplicates of ['first', 'all']) {
        const links = {
          position, duplicates, duplicateMarker: 'numeric', trailingLabel: 'marker',
          brackets: { open: '{', close: '}' }, content: 'Go', ariaLabelPrefix: 'Return ',
        }
        const html = createMd({
          references: { footnote: refs, endnote: refs },
          backlinks: { footnote: links, endnote: links },
          endnotes: { prefix: 'n-' },
        }).render(source)
        for (const prefix of ['fn', 'en']) {
          const all = duplicates === 'all'
          const label = before && all ? 'N1-2' : 'N1'
          const name = `${prefix} ${position} ${duplicates}`
          assert.ok(html.includes(`<sup class="${prefix}-noteref-wrapper"><a href="#${prefix}1" id="${prefix}-ref1-2" class="${prefix}-noteref" role="doc-noteref">(${label})</a></sup>`), name)
          assert.strictEqual(html.includes(`<span class="${prefix}-label">{N1}</span>`), !before, name)
          const targets = [...html.matchAll(new RegExp(`href="#${prefix}-ref1-(\\d)"`, 'g'))].map(m => m[1])
          assert.strictEqual(targets.join(''), (all ? '12' : '1').repeat(Number(before) + Number(after)), name)
          const backlink = `class="${prefix}-backlink" role="doc-backlink"`
          assert.strictEqual(html.includes(`${backlink}>{${label}}</a>`), before, name)
          const trailing = all ? 'Return N1-2">Go<sup>2</sup>' : 'Return N1">Go'
          assert.strictEqual(html.includes(`${backlink} aria-label="${trailing}</a>`), after, name)
        }
      }
    }
  })

  check('anchor-name-default-and-override', () => {
    const instance = createMd()
    let reads = 0
    const env = { get docId() { reads++; return 'doc 1' } }
    const tokens = instance.parse('A[^a]\n\n[^a]: text', env)
    const ref = tokens[1].children.find(t => t.type === 'footnote_ref')
    const renderer = instance.renderer
    const render = () => renderer.rules.footnote_ref([ref], 0, instance.options, env, renderer)
    const original = renderer.rules.footnote_anchor_name
    assert.ok(render().includes('href="#fn-doc%201-1" id="fn-doc%201-ref1"'))
    assert.strictEqual(reads, 1)
    renderer.rules.footnote_anchor_name = (...args) => '-custom' + original(...args)
    assert.ok(render().includes('href="#fn-custom-doc%201-1"'))
    delete renderer.rules.footnote_anchor_name
    assert.ok(render().includes('href="#fn-doc%201-1"'))
  })

  check('option-validation-before-registration', () => {
    const instance = mdit()
    assert.throws(() => instance.use(footnotes, { typo: 1, labelBra: '(' }), /"labelBra" has been removed/)
    assert.throws(() => instance.use(footnotes, { backlinks: { typo: 1, content: 'Go' } }), /"backlinks\.content" has been removed/)
    assert.throws(() => instance.use(footnotes, { constructor: 1 }), /Unknown option "constructor"/)
    assert.throws(() => instance.use(footnotes, { endnotes: { section: [] } }), /"endnotes\.section" must be an object/)
    assert.throws(() => instance.use(footnotes, { references: { footnote: { brackets: { left: '(' } } } }), /Unknown option "references\.footnote\.brackets\.left"/)
    assert.ok(instance.use(footnotes).render('A[^a]\n\n[^a]: text').includes('id="fn1"'))
  })

  check('image-alt-references', () => {
    const source = '![alt[^a] ![inner[^en-b]](inner.png)](a.png)\n\n[^a]: foot\n[^en-b]: end\n'
    const html = md.render(source)
    assert.ok(html.includes('alt="alt[^a] inner[^en-b]"'))
    assert.ok(!html.includes('role="doc-backlink"'))

    const mixed = 'A[^a] ![alt[^a][^en-b]][img] B[^a] C[^en-b]\n\n[img]: a.png\n\n[^a]: foot\n[^en-b]: end\n'
    const env = {}
    const result = mdBacklinksBeforeAll.render(mixed, env)
    assert.ok(result.includes('alt="alt[^a][^en-b]"'))
    assert.deepStrictEqual(env.footnotes.totalCounts, [2])
    assert.deepStrictEqual(env.endnotes.totalCounts, [1])
    for (const id of ['fn-ref1-a', 'fn-ref1-b', 'en-ref1']) {
      assert.ok(result.includes(`id="${id}"`))
      assert.ok(result.includes(`href="#${id}"`))
    }
    const alt = '![only[^x&"]](a.png)\n\n![again[^x&"]](b.png) B[^x&"]\n\n[^x&"]: real\n'
    const escaped = md.render(alt)
    assert.ok(escaped.includes('alt="only[^x&amp;&quot;]"'))
    assert.ok(escaped.includes('id="fn-ref1"'))
    assert.ok(escaped.includes('href="#fn-ref1"'))
  })

  check('note-insertion-prefix-and-map', () => {
    const mdSparse = createMd({ backlinks: { footnote: { position: 'both' } } })
    let original
    mdSparse.core.ruler.after('inline', 'protect_unaffected_prefix', (state) => {
      original = state.tokens
      Object.defineProperty(original, 0, { writable: false })
      const open = original.find(t => t.type === 'footnote_open')
      // An earlier rule may have left indexes unusable as numeric insertion keys.
      open.meta.closeIndex = String(open.meta.closeIndex)
    })
    const env = {}
    const source = 'Prefix\n\nA[^a] B[^en-b]\n\n[^a]:\n    - item\n\n[^en-b]: end\n'
    const tokens = mdSparse.parse(source, env)
    assert.strictEqual(tokens, original)
    const open = tokens.findIndex(t => t.type === 'footnote_open')
    const close = tokens.findIndex(t => t.type === 'footnote_close')
    const lead = tokens[open + 1]
    assert.strictEqual(lead.type, 'paragraph_open')
    assert.strictEqual(lead.level, tokens[open].level + 1)
    assert.deepStrictEqual(lead.map, tokens[open].map)
    assert.notStrictEqual(lead.map, tokens[open].map)
    assert.strictEqual(tokens[close - 2].children[0].type, 'html_inline')
    const endnote = tokens.findIndex(t => t.type === 'footnote_open' && t.meta.isEndnote)
    const children = tokens[endnote + 2].children
    assert.deepStrictEqual(children.map(t => t.type), ['footnote_anchor', 'text', 'html_inline'])
    assert.strictEqual(children[1].content, ' end ')

    mdSparse.renderer.rules.footnote_space = () => ' '
    const separated = mdSparse.parse(source, {})
    const body = separated[endnote + 2].children
    assert.deepStrictEqual(body.map(t => t.type),
      ['footnote_anchor', 'footnote_space', 'text', 'footnote_space', 'html_inline'])
    assert.strictEqual(body[2].content, 'end')
    assert.strictEqual(tokens.at(-1).content, '</ol>\n</section>\n')
  })

  check('empty-note-shared-insertion', () => {
    const instance = createMd({ backlinks: { footnote: { position: 'after' } } })
    const source = 'A[^x]\n\n[^x]:\n\nFollowing paragraph'
    const html = instance.render(source)
    assert.ok(html.includes('<p><span class="fn-label">[1]</span></p>\n<p><a href="#fn-ref1"'))
    assert.ok(html.endsWith('</a></p>\n</aside>\n<p>Following paragraph</p>\n'))
  })

  check('env-reset', () => {
    const env = {}
    md.render('A[^1]\n\n[^1]: one\n', env)
    const rendered = md.render('B[^1]\n', env)
    assert.strictEqual(rendered, '<p>B[^1]</p>\n')
  })

  check('parse-no-env', () => {
    md.parse('no footnote here')
  })

  check('suffix-aa', () => {
    const manyRefs = Array(27).fill('[^1]').join('')
    const mdMany = createMd({
      backlinks: {
        footnote: { position: 'before', duplicates: 'all' },
        endnote: { position: 'before', duplicates: 'all' },
      },
    })
    const rendered = mdMany.render(`P ${manyRefs}\n\n[^1]: note\n`)
    assert.ok(rendered.includes('id="fn-ref1-aa"'))
    assert.ok(!rendered.includes('fn-ref1-{'))
  })

  check('suffix-caches-by-marker', () => {
    const instance = createMd({ backlinks: {
      footnote: { duplicateMarker: 'numeric', duplicates: 'all' },
      endnote: { duplicateMarker: 'alpha' },
    } })
    const refs = '[^a][^en-b]'.repeat(27)
    const html = instance.render(`${refs}\n\n[^a]: foot\n[^en-b]: end`)
    for (const id of ['fn-ref1-26', 'fn-ref1-27', 'en-ref1-z', 'en-ref1-aa']) {
      assert.ok(html.includes(`id="${id}"`))
      assert.ok(html.includes(`href="#${id}"`))
    }
  })

  check('aria-prefix', () => {
    const mdAriaPrefix = createMd({
      backlinks: {
        footnote: { position: 'after', duplicates: 'all', ariaLabelPrefix: 'Alias ' },
        endnote: { position: 'after', duplicates: 'all', ariaLabelPrefix: 'Alias ' },
      },
    })
    const rendered = mdAriaPrefix.render('P[^1][^1]\n\n[^1]: note\n')
    assert.ok(rendered.includes('aria-label="Alias 1-a"'))
  })

  check('locale-ja-footnote-aria-default', () => {
    const mdLocalizedFootnote = createMd({
      backlinks: {
        footnote: { position: 'after', duplicates: 'first' },
      },
    })
    const rendered = mdLocalizedFootnote.render('P[^1]\n\n[^1]: note\n', { locale: 'ja' })
    assert.ok(rendered.includes('aria-label="元の参照に戻る 1"'))
  })

  check('locale-ja-endnote-defaults', () => {
    const rendered = md.render('A[^en-1]\n\n[^en-1]: note\n', { locale: 'ja' })
    assert.ok(rendered.includes('<section aria-label="後注" id="endnotes" role="doc-endnotes">'))
    assert.ok(rendered.includes('aria-label="元の参照に戻る E1">↩</a>'))
  })

  check('locale-preferred-locales-fallback', () => {
    const rendered = md.render('A[^en-1]\n\n[^en-1]: note\n', { preferredLocales: ['ja-JP'] })
    assert.ok(rendered.includes('<section aria-label="後注" id="endnotes" role="doc-endnotes">'))
  })

  check('locale-preferred-languages-compat', () => {
    const rendered = md.render('A[^en-1]\n\n[^en-1]: note\n', { preferredLanguages: ['ja'] })
    assert.ok(rendered.includes('<section aria-label="後注" id="endnotes" role="doc-endnotes">'))
  })

  check('locale-lang-compat', () => {
    const rendered = md.render('A[^en-1]\n\n[^en-1]: note\n', { lang: 'ja' })
    assert.ok(rendered.includes('<section aria-label="後注" id="endnotes" role="doc-endnotes">'))
  })

  check('locale-unknown-falls-back-to-en', () => {
    const rendered = md.render('A[^en-1]\n\n[^en-1]: note\n', { locale: 'fr' })
    assert.ok(rendered.includes('<section aria-label="Notes" id="endnotes" role="doc-endnotes">'))
    assert.ok(rendered.includes('aria-label="Back to reference E1">↩</a>'))
  })

  check('locale-explicit-override-wins', () => {
    const mdLocaleOverride = createMd({
      backlinks: {
        endnote: { ariaLabelPrefix: 'Alias ' },
      },
      endnotes: {
        section: {
          label: 'Custom Notes',
        },
      },
    })
    const rendered = mdLocaleOverride.render('A[^en-1]\n\n[^en-1]: note\n', { locale: 'ja' })
    assert.ok(rendered.includes('<section aria-label="Custom Notes" id="endnotes" role="doc-endnotes">'))
    assert.ok(rendered.includes('aria-label="Alias E1">↩</a>'))
    assert.ok(!rendered.includes('aria-label="後注"'))
    assert.ok(!rendered.includes('元の参照に戻る'))
  })

  check('locale-explicit-empty-disables-auto', () => {
    const mdLocaleEmpty = createMd({
      backlinks: {
        endnote: { ariaLabelPrefix: '' },
      },
      endnotes: {
        section: {
          label: '',
        },
      },
    })
    const rendered = mdLocaleEmpty.render('A[^en-1]\n\n[^en-1]: note\n', { locale: 'ja' })
    assert.ok(rendered.includes('<section id="endnotes" role="doc-endnotes">'))
    assert.ok(!rendered.includes('aria-label="元の参照に戻る'))
    assert.ok(!rendered.includes('aria-label="後注"'))
  })

  check('locale-per-render-switch', () => {
    const env = { locale: 'ja' }
    const renderedJa = md.render('A[^en-1]\n\n[^en-1]: note\n', env)
    env.locale = 'en-US'
    const renderedEn = md.render('A[^en-1]\n\n[^en-1]: note\n', env)
    assert.ok(renderedJa.includes('aria-label="後注"'))
    assert.ok(renderedEn.includes('aria-label="Notes"'))
    assert.ok(!renderedEn.includes('aria-label="後注"'))
  })

  check('per-kind-backlink-content-and-aria', () => {
    const mdPerKindBacklinks = createMd({
      backlinks: {
        footnote: { position: 'after', duplicates: 'all', content: '↩', trailingLabel: 'marker', ariaLabelPrefix: 'Back to footnote reference ' },
        endnote: { position: 'after', duplicates: 'all', content: '↑', trailingLabel: 'marker', ariaLabelPrefix: 'Back to endnote reference ' },
      },
    })
    const rendered = mdPerKindBacklinks.render('A[^1][^1] B[^en-1][^en-1]\n\n[^1]: foot\n[^en-1]: end\n')
    assert.ok(rendered.includes('aria-label="Back to footnote reference 1-a">↩<sup>a</sup>'))
    assert.ok(rendered.includes('aria-label="Back to endnote reference E1-a">↑<sup>a</sup>'))
  })

  check('partial-endnote-options-keep-kind-defaults', () => {
    const rendered = createMd({
      backlinks: {
        endnote: { content: '↑' },
      },
    }).render('A[^en-1][^en-1]\n\n[^en-1]: note\n')
    assert.ok(rendered.includes('<p><span class="en-label">[E1]</span> note <a href="#en-ref1-a" class="en-backlink" role="doc-backlink" aria-label="Back to reference E1-a">↑<sup>a</sup></a><a href="#en-ref1-b" class="en-backlink" role="doc-backlink" aria-label="Back to reference E1-b">↑<sup>b</sup></a></p>'))
  })

  check('invalid-endnote-backlink-values-keep-kind-defaults', () => {
    const rendered = createMd({
      backlinks: {
        endnote: {
          position: 'invalid',
          duplicates: 'invalid',
          duplicateMarker: 'invalid',
          trailingLabel: 'invalid',
        },
      },
    }).render('A[^en-1][^en-1]\n\n[^en-1]: note\n')
    assert.ok(rendered.includes('<span class="en-label">[E1]</span> note'))
    assert.ok(rendered.includes('href="#en-ref1-a"'))
    assert.ok(rendered.includes('href="#en-ref1-b"'))
    assert.ok(rendered.includes('↩<sup>a</sup>'))
    assert.ok(rendered.includes('↩<sup>b</sup>'))
  })

  check('after-first-single-backlink', () => {
    const mdAfterFirst = createMd({
      backlinks: {
        footnote: { position: 'after', duplicates: 'first', trailingLabel: 'marker' },
        endnote: { position: 'after', duplicates: 'first', trailingLabel: 'marker' },
      },
    })
    const rendered = mdAfterFirst.render('P[^1][^1]\n\n[^1]: note\n')
    const backlinkCount = (rendered.match(/class="fn-backlink"/g) || []).length
    assert.strictEqual(backlinkCount, 1)
    assert.ok(rendered.includes('href="#fn-ref1-a"'))
    assert.ok(!rendered.includes('<sup>a</sup>'))
  })

  check('removed-top-level-option-fails', () => {
    assert.throws(
      () => createMd({ labelBra: '(' }),
      /Option "labelBra" has been removed/
    )
  })

  check('removed-shared-backlink-option-fails', () => {
    assert.throws(
      () => createMd({ backlinks: { content: 'BACK' } }),
      /Option "backlinks\.content" has been removed/
    )
  })

  check('duplicate-strict', () => {
    const mdStrict = createMd({ duplicates: { policy: 'strict' } })
    assert.throws(
      () => mdStrict.render('A[^1]\n\n[^1]: one\n[^1]: two\n'),
      /Duplicate footnote label "1"/
    )
  })

  check('duplicate-strict-endnote', () => {
    const mdStrictEndnote = createMd({ duplicates: { policy: 'strict' } })
    assert.throws(
      () => mdStrictEndnote.render('A[^en-1]\n\n[^en-1]: one\n[^en-1]: two\n'),
      /Duplicate footnote label "en-1"/
    )
  })

  check('duplicate-policy-fallback', () => {
    const mdInvalidPolicy = createMd({ duplicates: { policy: 'invalid-value' } })
    const rendered = mdInvalidPolicy.render('A[^1]\n\n[^1]: one\n[^1]: two\n')
    assert.ok(rendered.includes('class="fn footnote-error"'))
    assert.ok(rendered.includes('footnote-error-message'))
  })

  check('duplicate-diagnostics', () => {
    const env = {}
    md.render('A[^1]\n\n[^1]: one\n[^1]: two\n', env)
    assert.ok(Array.isArray(env.footnoteHereDiagnostics.duplicateDefinitions))
    assert.strictEqual(env.footnoteHereDiagnostics.duplicateDefinitions.length, 1)
    assert.strictEqual(env.footnoteHereDiagnostics.duplicateDefinitions[0].label, '1')
  })

  check('duplicate-body-env-rollback', () => {
    const env = {}
    const rendered = md.render('A[^1] B[^2]\n\n[^1]: one\n\n[^1]:\n    duplicate\n    [^2]: nested\n', env)
    assert.ok(rendered.includes('B[^2]'))
    assert.ok(!rendered.includes('id="fn-ref2"'))
    assert.ok(!rendered.includes('id="fn2"'))
    assert.strictEqual(env.footnotes.length, 1)
    assert.strictEqual(env.footnotes.refs[':2'], undefined)
    assert.strictEqual(env.footnoteHereDiagnostics.duplicateDefinitions.length, 1)
  })

  check('duplicate-diagnostics-reset', () => {
    const env = {}
    md.render('A[^1]\n\n[^1]: one\n[^1]: two\n', env)
    md.render('B[^1]\n\n[^1]: one\n', env)
    assert.strictEqual(env.footnoteHereDiagnostics, undefined)
  })

  check('duplicate-after-backlink', () => {
    const mdAfterDuplicate = createMd({
      backlinks: {
        footnote: { position: 'after', duplicates: 'all' },
        endnote: { position: 'after', duplicates: 'all' },
      },
    })
    const rendered = mdAfterDuplicate.render('A[^1][^1]\n\n[^1]: one\n[^1]: two\n')
    assert.ok(rendered.includes('class="fn-backlink footnote-error-backlink"'))
    assert.ok(rendered.includes('<span class="footnote-error-message">[Duplicate footnote label detected. Using the first definition.]</span>'))
  })

  check('style-injected-once', () => {
    const mdStyle = createMd({ duplicates: { injectStyle: true } })
    const rendered = mdStyle.render('A[^1] B[^2]\n\n[^1]: one\n[^1]: one-dup\n[^2]: two\n[^2]: two-dup\n')
    const styleCount = (rendered.match(/<style>/g) || []).length
    assert.strictEqual(styleCount, 1)
  })

  check('style-no-duplicate', () => {
    const mdStyle = createMd({ duplicates: { injectStyle: true } })
    const rendered = mdStyle.render('A[^1]\n\n[^1]: one\n')
    assert.ok(!rendered.includes('<style>'))
  })

  check('style-ignore-policy', () => {
    const mdStyleIgnore = createMd({ duplicates: { injectStyle: true, policy: 'ignore' } })
    const rendered = mdStyleIgnore.render('A[^1]\n\n[^1]: one\n[^1]: one-dup\n')
    assert.ok(!rendered.includes('<style>'))
  })

  check('style-endnote-duplicate', () => {
    const mdStyleEndnote = createMd({ duplicates: { injectStyle: true } })
    const rendered = mdStyleEndnote.render('A[^en-1]\n\n[^en-1]: one\n[^en-1]: one-dup\n')
    const styleCount = (rendered.match(/<style>/g) || []).length
    assert.strictEqual(styleCount, 1)
    assert.ok(rendered.includes('class="en-backlink footnote-error-backlink"'))
  })

  check('ignore-endnote-duplicate', () => {
    const mdIgnoreEndnote = createMd({ duplicates: { policy: 'ignore' } })
    const rendered = mdIgnoreEndnote.render('A[^en-1]\n\n[^en-1]: one\n[^en-1]: one-dup\n')
    assert.ok(!rendered.includes('footnote-error'))
    assert.ok(!rendered.includes('footnote-error-message'))
  })

  check('duplicate-message-escaped', () => {
    const mdEscapedMessage = createMd({ duplicates: { message: '<b>danger</b>' } })
    const rendered = mdEscapedMessage.render('A[^1]\n\n[^1]: one\n[^1]: one-dup\n')
    assert.ok(rendered.includes('&lt;b&gt;danger&lt;/b&gt;'))
    assert.ok(!rendered.includes('<span class="footnote-error-message"><b>danger</b></span>'))
  })

  check('option-strings-escaped', () => {
    const mdEscapedOpts = createMd({
      references: {
        footnote: { brackets: { open: '<', close: '>' } },
        endnote: { prefix: '<E>', brackets: { open: '<', close: '>' } },
      },
      backlinks: {
        footnote: { position: 'after', duplicates: 'all', brackets: { open: '<', close: '>' }, content: '<b>BACK</b>', ariaLabelPrefix: '"x"' },
        endnote: { position: 'after', duplicates: 'all', brackets: { open: '<', close: '>' }, content: '<b>BACK</b>', ariaLabelPrefix: '"x"' },
      },
      endnotes: {
        section: {
          label: '<Notes>',
          id: 'end" id2="x',
          className: 'cls" x="y',
          useHeading: true,
        },
      },
    })
    const rendered = mdEscapedOpts.render('A[^en-1]\n\n[^en-1]: one\n')
    assert.ok(rendered.includes('&lt;E&gt;'))
    assert.ok(rendered.includes('&lt;Notes&gt;'))
    assert.ok(rendered.includes('id="end&quot; id2=&quot;x"'))
    assert.ok(rendered.includes('class="cls&quot; x=&quot;y"'))
    assert.ok(rendered.includes('&lt;b&gt;BACK&lt;/b&gt;'))
    assert.ok(!rendered.includes('<b>BACK</b>'))
    assert.ok(rendered.includes('aria-label="&quot;x&quot;&lt;E&gt;1"'))
  })

  check('docid-footnote-link-consistency', () => {
    const env = { docId: 'doc1' }
    const rendered = md.render('A[^1]\n\n[^1]: one\n', env)
    assert.ok(rendered.includes('href="#fn-doc1-1"'))
    assert.ok(rendered.includes('id="fn-doc1-ref1"'))
    assert.ok(rendered.includes('id="fn-doc1-1"'))
    assert.ok(rendered.includes('href="#fn-doc1-ref1"'))
  })

  check('docid-sanitized', () => {
    const env = { docId: 'a\" b<' }
    const rendered = md.render('A[^en-1]\n\n[^en-1]: one\n', env)
    assert.ok(rendered.includes('id="en-a%22%20b%3C-1"'))
    assert.ok(rendered.includes('id="en-a%22%20b%3C-ref1"'))
    assert.ok(!rendered.includes('id="en-a" b<'))
  })

  check('docid-reused-env-updated', () => {
    const env = { docId: 'doc1' }
    md.render('A[^1]\n\n[^1]: one\n', env)
    env.docId = 'doc2'
    const rendered = md.render('B[^1]\n\n[^1]: two\n', env)
    assert.ok(rendered.includes('href="#fn-doc2-1"'))
    assert.ok(rendered.includes('id="fn-doc2-ref1"'))
    assert.ok(!rendered.includes('fn-doc1'))
  })

  check('repeated-render-stable', () => {
    const env = {}
    const tokens = mdBacklinksBeforeAll.parse('A[^1][^1]\n\n[^1]: one\n', env)
    const rendered1 = mdBacklinksBeforeAll.renderer.render(tokens, mdBacklinksBeforeAll.options, env)
    const rendered2 = mdBacklinksBeforeAll.renderer.render(tokens, mdBacklinksBeforeAll.options, env)
    assert.strictEqual(rendered1, rendered2)
    assert.ok(rendered1.includes('id="fn-ref1-a"'))
    assert.ok(rendered1.includes('id="fn-ref1-b"'))
  })

  check('custom-anchor-name-links-match', () => {
    const mdCustomAnchorName = createMd()
    mdCustomAnchorName.renderer.rules.footnote_anchor_name = (tokens, idx) => `-custom-${tokens[idx].meta.id + 1}`
    const rendered = mdCustomAnchorName.render('A[^1] B[^en-1]\n\n[^1]: foot\n[^en-1]: end\n')
    assert.ok(rendered.includes('href="#fn-custom-1"'))
    assert.ok(rendered.includes('<aside id="fn-custom-1"'))
    assert.ok(rendered.includes('href="#en-custom-1"'))
    assert.ok(rendered.includes('<li id="en-custom-1">'))
  })

  check('duplicate-use-fails-fast', () => {
    const mdDoubleUse = mdit().use(footnotes)
    assert.throws(
      () => mdDoubleUse.use(footnotes),
      /Plugin is already installed/
    )
  })

  check('list-leading-label-paragraph', () => {
    const rendered = md.render('A[^1]\n\n[^1]:\n    - one\n    - two\n')
    assert.ok(rendered.includes('<p><a href="#fn-ref1" class="fn-backlink" role="doc-backlink">[1]</a></p>\n<ul>'))
  })

  check('heading-leading-label-paragraph', () => {
    const rendered = md.render('A[^1]\n\n[^1]:\n    # head\n    text\n')
    assert.ok(rendered.includes('<p><a href="#fn-ref1" class="fn-backlink" role="doc-backlink">[1]</a></p>\n<h1>head</h1>'))
  })

  check('blockquote-leading-label-paragraph', () => {
    const rendered = md.render('A[^1]\n\n[^1]:\n    > quote\n')
    assert.ok(rendered.includes('<p><a href="#fn-ref1" class="fn-backlink" role="doc-backlink">[1]</a></p>\n<blockquote>'))
  })

  check('fence-leading-and-trailing-paragraphs', () => {
    const mdAfterFirst = createMd({
      backlinks: {
        footnote: { position: 'after', duplicates: 'first' },
        endnote: { position: 'after', duplicates: 'first' },
      },
    })
    const rendered = mdAfterFirst.render('A[^1]\n\n[^1]:\n    ```js\n    console.log(1)\n    ```\n')
    assert.ok(rendered.includes('<p><span class="fn-label">[1]</span></p>\n<pre><code class="language-js">'))
    assert.ok(rendered.includes('</code></pre>\n<p><a href="#fn-ref1" class="fn-backlink" role="doc-backlink" aria-label="Back to reference 1">↩</a></p>'))
  })

  check('trailing-backlinks-moved-to-note-end', () => {
    const mdAfterAll = createMd({
      backlinks: {
        footnote: { position: 'after', duplicates: 'all' },
        endnote: { position: 'after', duplicates: 'all' },
      },
    })
    const rendered = mdAfterAll.render('A[^1][^1]\n\n[^1]: text\n\n    - one\n')
    assert.ok(rendered.includes('<p><span class="fn-label">[1]</span> text</p>\n<ul>'))
    assert.ok(rendered.includes('</ul>\n<p><a href="#fn-ref1-a" class="fn-backlink" role="doc-backlink" aria-label="Back to reference 1-a">↩</a><a href="#fn-ref1-b" class="fn-backlink" role="doc-backlink" aria-label="Back to reference 1-b">↩</a></p>'))
  })

  check('endnote-list-leading-label-paragraph', () => {
    const rendered = md.render('A[^en-1]\n\n[^en-1]:\n    - one\n')
    assert.ok(rendered.includes('<li id="en1">\n<p><span class="en-label">[E1]</span></p>\n<ul>'))
    assert.ok(rendered.includes('</ul>\n<p><a href="#en-ref1" class="en-backlink" role="doc-backlink" aria-label="Back to reference E1">↩</a></p>'))
  })

  check('endnotes-heading-level', () => {
    const mdHeadingLevel = createMd({
      endnotes: {
        section: {
          label: 'Custom Notes',
          useHeading: true,
          headingLevel: 4,
        },
      },
    })
    const rendered = mdHeadingLevel.render('A[^en-1]\n\n[^en-1]: note\n')
    assert.ok(rendered.includes('<h4>Custom Notes</h4>'))
  })

  check('endnotes-heading-level-fallback', () => {
    const mdHeadingLevelInvalid = createMd({
      endnotes: {
        section: {
          label: 'Custom Notes',
          useHeading: true,
          headingLevel: 9,
        },
      },
    })
    const rendered = mdHeadingLevelInvalid.render('A[^en-1]\n\n[^en-1]: note\n')
    assert.ok(rendered.includes('<h2>Custom Notes</h2>'))
    assert.ok(!rendered.includes('<h9>'))
  })

  check('orphan-footnote-no-broken-backlink', () => {
    const rendered = md.render('[^1]: orphan\n')
    assert.ok(rendered.includes('<span class="fn-label">[1]</span> orphan'))
    assert.ok(!rendered.includes('class="fn-backlink"'))
  })

  check('orphan-after-mode-no-broken-backlink', () => {
    const mdAfterOrphan = createMd({
      backlinks: {
        footnote: { position: 'after', duplicates: 'all' },
        endnote: { position: 'after', duplicates: 'all' },
      },
    })
    const rendered = mdAfterOrphan.render('[^1]: orphan\n')
    assert.ok(rendered.includes('<span class="fn-label">[1]</span> orphan'))
    assert.ok(!rendered.includes('class="fn-backlink"'))
  })

  check('no-backlinks-still-labelled', () => {
    const mdNoBacklinks = createMd({
      backlinks: {
        footnote: { position: 'none', duplicates: 'all' },
        endnote: { position: 'none', duplicates: 'all', trailingLabel: 'marker' },
      },
    })
    const rendered = mdNoBacklinks.render('A[^1][^1] B[^en-1][^en-1]\n\n[^1]: foot\n[^en-1]: end\n')
    assert.ok(rendered.includes('<span class="fn-label">[1]</span> foot'))
    assert.ok(rendered.includes('<span class="en-label">[E1]</span> end'))
    assert.ok(!rendered.includes('class="fn-backlink"'))
    assert.ok(!rendered.includes('class="en-backlink"'))
  })

  check('split-backlinks-by-kind', () => {
    const rendered = md.render('A[^1][^1] B[^en-1][^en-1]\n\n[^1]: foot\n[^en-1]: end\n')
    assert.ok(rendered.includes('<aside id="fn1" class="fn" role="doc-footnote">\n<p><a href="#fn-ref1-a" class="fn-backlink" role="doc-backlink">[1]</a> foot</p>\n</aside>'))
    assert.ok(!rendered.includes('href="#fn-ref1-b" class="fn-backlink"'))
    assert.ok(rendered.includes('href="#en-ref1-a" class="en-backlink"'))
    assert.ok(rendered.includes('href="#en-ref1-b" class="en-backlink"'))
    assert.ok(rendered.includes('↩<sup>a</sup>'))
    assert.ok(rendered.includes('↩<sup>b</sup>'))
  })

  check('definition-stops-at-first-close-bracket', () => {
    const rendered = md.render('A[^a]b]\n\n[^a]b]: not a definition\n')
    assert.strictEqual(rendered, '<p>A[^a]b]</p>\n<p>[^a]b]: not a definition</p>\n')
  })

  check('docid-lone-surrogate-safe', () => {
    const rendered = md.render('A[^1]\n\n[^1]: note\n', { docId: 'bad\uD800id' })
    assert.ok(rendered.includes('id="fn-bad%EF%BF%BDid-ref1"'))
    assert.ok(rendered.includes('id="fn-bad%EF%BF%BDid-1"'))
  })

  check('custom-anchor-name-receives-renderer-options', () => {
    const mdRendererOptions = mdit({ xhtmlOut: true }).use(footnotes)
    mdRendererOptions.renderer.rules.footnote_anchor_name = (tokens, idx, options) => `${options.xhtmlOut ? '-xhtml-' : '-html-'}${tokens[idx].meta.id + 1}`
    const rendered = mdRendererOptions.render('A[^1]\n\n[^1]: note\n')
    assert.ok(rendered.includes('href="#fn-xhtml-1"'))
    assert.ok(rendered.includes('id="fn-xhtml-1"'))
  })

  check('nested-endnotes-flattened', () => {
    const source = 'A[^en-1] B[^en-2]\n\n[^en-1]:\n    outer\n    [^en-2]: nested\n'
    const rendered = md.render(source)
    assert.strictEqual((rendered.match(/<li id="en/g) || []).length, 2)
    assert.strictEqual((rendered.match(/<\/li>/g) || []).length, 2)
    assert.ok(rendered.indexOf('<li id="en1">') < rendered.indexOf('<li id="en2">'))
    assert.ok(rendered.indexOf('</li>\n<li id="en2">') > 0)
    assert.ok(!rendered.slice(0, rendered.indexOf('<section')).includes('</li>'))
  })

  check('endnote-order-and-validation', () => {
    const source = 'A[^en-1] B[^en-2] C[^1]\n\n[^en-1]: one\n\nMiddle\n\n[^1]: foot\n\n[^en-2]: two\n\nEnd\n'
    const mdMoved = createMd()
    let initial
    mdMoved.core.ruler.before('endnotes_move', 'capture_notes', (state) => {
      initial = state.tokens
      const blocks = initial.filter(t => t.type === 'footnote_open' && t.meta.isEndnote)
      // Simulate a plugin reordering the two endnotes before the move.
      const first = initial.indexOf(blocks[0])
      const last = initial.indexOf(blocks[1])
      const a = initial.slice(first, blocks[0].meta.closeIndex + 1)
      const b = initial.slice(last, blocks[1].meta.closeIndex + 1)
      initial.splice(last, b.length, ...a)
      initial.splice(first, a.length, ...b)
    })
    const env = {}
    const tokens = mdMoved.parse(source, env)
    assert.strictEqual(tokens, initial)
    const html = mdMoved.renderer.render(tokens, mdMoved.options, env)
    assert.match(html, /Middle<\/p>\n<aside id="fn1".*End<\/p>\n<section.*<li id="en1">.* one .*<li id="en2">.* two /s)

    for (const damage of ['missing-close', 'wrong-kind', 'duplicate-id']) {
      const malformed = createMd()
      let before
      malformed.core.ruler.before('endnotes_move', 'damage_notes', (state) => {
        const blocks = state.tokens.filter(t => t.type === 'footnote_open' && t.meta.isEndnote)
        const lastClose = state.tokens.findLast(t => t.type === 'footnote_close')
        if (damage === 'missing-close') state.tokens.splice(state.tokens.indexOf(lastClose), 1)
        if (damage === 'wrong-kind') lastClose.meta.isEndnote = false
        if (damage === 'duplicate-id') blocks[1].meta.id = blocks[0].meta.id
        before = state.tokens.slice()
      })
      assert.deepStrictEqual(malformed.parse(source, {}), before, damage)
    }
  })

  check('nested-footnote-batched-insertions', () => {
    const mdNestedAfter = createMd({ backlinks: { footnote: { position: 'after' } } })
    const source = 'A[^1] B[^2]\n\n[^1]:\n    - outer\n\n    [^2]:\n        - nested\n'
    const rendered = mdNestedAfter.render(source)
    const innerBacklink = rendered.indexOf('href="#fn-ref2"')
    const innerClose = rendered.indexOf('</aside>', innerBacklink)
    const outerBacklink = rendered.indexOf('href="#fn-ref1"', innerClose)
    const outerClose = rendered.indexOf('</aside>', outerBacklink)
    assert.ok(innerBacklink > 0)
    assert.ok(innerBacklink < innerClose)
    assert.ok(innerClose < outerBacklink)
    assert.ok(outerBacklink < outerClose)
    assert.strictEqual((rendered.match(/<aside /g) || []).length, 2)
    assert.strictEqual((rendered.match(/<\/aside>/g) || []).length, 2)
  })

  check('earlier-core-token-insertion-safe', () => {
    const mdShifted = createMd()
    mdShifted.core.ruler.after('inline', 'test_shift_before_footnote_anchor', (state) => {
      const token = new state.Token('html_block', '', 0)
      token.content = '<!-- shifted -->\n'
      state.tokens.unshift(token)
    })
    const rendered = mdShifted.render('A[^1]\n\n[^1]:\n    - item\n')
    assert.ok(rendered.includes('<a href="#fn-ref1" class="fn-backlink"'))
    assert.ok(rendered.includes('<aside id="fn1"'))
  })

  check('many-block-note-insertions', () => {
    const count = 120
    const refs = []
    const definitions = []
    for (let i = 1; i <= count; i++) {
      refs.push(`[^${i}]`)
      definitions.push(`[^${i}]:\n    - item ${i}`)
    }
    const mdManyBlocks = createMd({ backlinks: { footnote: { position: 'both' } } })
    mdManyBlocks.core.ruler.before('footnote_anchor', 'guard_batch_insertions', (state) => {
      state.tokens.splice = () => assert.fail('Repeated document splices in a batch')
    })
    const rendered = mdManyBlocks.render(`Refs ${refs.join(' ')}\n\n${definitions.join('\n\n')}`)
    assert.strictEqual((rendered.match(/<aside /g) || []).length, count)
    assert.strictEqual((rendered.match(/class="fn-backlink"/g) || []).length, count * 2)
    assert.ok(rendered.includes(`id="fn${count}"`))
  })

  check('attrs on footnotes and endnotes', () => {
    const quoted = '27" モニター {.note}'
    const source = '本文[^n][^n][^en-x][^en-x]\n\n[^n]: ' + quoted
      + '\n\n[^en-x]: 先頭 {.first}\n\n    末尾 {.last}\n    {.box #other role=bad data-x="a&b"}'
    assert.ok(createMd().render(source).includes('末尾 {.last}\n{.box'))
    for (const attrs of [upstreamAttrs, peaceroadAttrs]) {
      const recognizesQuote = attrs === peaceroadAttrs
      const baseline = mdit().use(attrs)
      const paragraph = recognizesQuote
        ? '<p class="note">27&quot; モニター</p>\n'
        : '<p>27&quot; モニター {.note}</p>\n'
      assert.equal(baseline.render(quoted), paragraph)
      for (const attrsFirst of [true, false]) {
        const make = (options, filters) => attrsFirst
          ? mdit().use(attrs, filters).use(footnotes, options)
          : createMd(options).use(attrs, filters)
        const parser = make()
        const env = {}
        const tokens = parser.parse(source, env)
        const html = parser.renderer.render(tokens, parser.options, env)
        assert.equal(parser.renderer.render(tokens, parser.options, env), html)
        assert.deepEqual(tokens.filter(t => t.type === 'paragraph_open').map(t => t.attrGet('class')),
          [null, recognizesQuote ? 'note' : null, 'first', 'last'])
        const endnote = tokens.find(t => t.type === 'footnote_open' && t.meta.isEndnote)
        assert.equal(endnote.attrGet('class'), 'box')
        assert.deepEqual(endnote.map, [4, 8])
        assert.ok(html.includes(paragraph.replace('>27', '><a href="#fn-ref1-a" class="fn-backlink" role="doc-backlink">[1]</a> 27')))
        assert.ok(html.includes('<li id="en1" class="box" data-x="a&amp;b">\n<p class="first"><span class="en-label">[E1]</span> 先頭</p>'))
        assert.ok(html.includes('<p class="last">末尾 <a href="#en-ref1-a"'))
        assert.ok(html.includes('href="#en-ref1-b"'))
        const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1])
        assert.equal(new Set(ids).size, ids.length)
        for (const [, target] of html.matchAll(/ href="#([^"]+)"/g)) assert.ok(ids.includes(target))
        assert.equal(parser.render('普通の段落', env), '<p>普通の段落</p>\n')
        assert.equal(parser.render(source, env), html)

        const list = parser.render('本文[^n]\n\n[^n]: - 文&amp;{.item}\n    {.list}')
        assert.ok(list.includes('<ul class="list">\n<li class="item">文&amp;</li>\n</ul>'))
        const after = make({ backlinks: { footnote: { position: 'after' } } })
        const body = after.render('本文[^n]\n\n[^n]: 本文 {.p}\n    {.box #other ROLE=bad}')
        assert.ok(body.includes('<aside id="fn1" class="fn box" role="doc-footnote">\n<p class="p"><span class="fn-label">[1]</span> 本文 <a href="#fn-ref1"'))
        const empty = '本文[^n][^en-x]\n\n[^n]: {.first}\n\n    {.last}\n\n[^en-x]: 先頭\n\n    {.last}'
        const last = after.render(empty, env)
        assert.ok(last.includes('<p class="first"><span class="fn-label">[1]</span></p>'))
        for (const prefix of ['fn', 'en']) assert.ok(last.includes('<p class="last"><a href="#' + prefix + '-ref1"'))
        assert.ok(after.render(empty.replace('{.last}', '&#32; {.last}'), env)
          .includes('<p class="last">  <a href="#fn-ref1"'))

        const filtered = make({}, { allowedAttributes: ['class'], allowedAttributeValues: ['keep'] })
        const result = filtered.render('本文[^n]\n\n[^n]: 本文 {.drop #keep}\n    {.keep data-x=keep}')
        assert.ok(result.includes('<aside id="fn1" class="fn keep" role="doc-footnote">\n<p>'))
        assert.ok(result.includes('</a> 本文</p>'))
        assert.ok(!result.includes('data-x='))
      }
    }
  })

  check('markdown-it-noop-parity', () => {
    const parityCases = [
      {
        options: {},
        source: 'A [reference][target].\n\n[target]: https://example.com "Title"\n',
      },
      {
        options: {},
        source: '![alt `code` *text*](https://example.com/image.png)\n',
      },
      {
        options: { linkify: true },
        source: 'Visit https://example.com/path。次\n',
      },
      {
        options: {},
        source: '&copy; &copy and &#169; &#169\n',
      },
      {
        options: {},
        source: '![A][図　A] ![B][図 B] [C][図\u00A0B]\n\n[図　A]: a.png\n[図　B]: b.png\n',
      },
      {
        options: {},
        source: '| A | B |\n| - | - |\n| ![](a.png) |\n',
      },
      {
        options: { html: true },
        source: '<div　class="x">\ntext\n\n<div class="y">\ntext\n',
      },
    ]
    for (const { options, source } of parityCases) {
      const plain = mdit(options)
      const withFootnotes = mdit(options).use(footnotes)
      const plainEnv = {}
      const footnoteEnv = {}
      assert.deepStrictEqual(withFootnotes.parse(source, footnoteEnv), plain.parse(source, plainEnv))
      assert.deepStrictEqual(footnoteEnv, plainEnv)
    }
  })

  check('markdown-it-preset-smoke', () => {
    for (const preset of ['default', 'commonmark', 'zero']) {
      const rendered = mdit(preset).use(footnotes).render('A[^1]\n\n[^1]: note\n')
      assert.ok(rendered.includes('<aside id="fn1"'))
    }
  })

  return pass
}

for (const [name, instance] of fixtures) runFixture(name, instance)
const pass = runDirectTests()

if (pass) {
  console.log('Passed all test.')
} else {
  process.exitCode = 1
}
