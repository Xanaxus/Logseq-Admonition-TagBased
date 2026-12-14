/**
 * Unit tests for the pure rewrite logic. Run with: `deno task test`
 *
 * These import the real src modules (none pull in the Logseq runtime),
 * so they exercise exactly the code that ships.
 */
import {
  buildWrapped,
  earliest,
  findLiteralOpeners,
} from '../src/transform.ts'
import { detectLabelTag, generateOverlayCSS } from '../src/overlays.ts'
import { classifyTag } from '../src/callouts.ts'
import { buildRuntimeConfig } from '../src/settings.ts'

const config = buildRuntimeConfig()
const classify = (name: string) => classifyTag(name, config)

let passed = 0
let failed = 0

function eq(label: string, actual: unknown, expected: unknown): void {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a === e) {
    passed++
    console.log(`  ok   ${label}`)
  } else {
    failed++
    console.error(`  FAIL ${label}\n       expected: ${e}\n       actual:   ${a}`)
  }
}

/** Convenience: detect the earliest literal opener and wrap. */
function wrap(raw: string): string {
  const op = earliest(findLiteralOpeners(raw, classify))
  if (!op) throw new Error('no opener found')
  return buildWrapped(raw, op)
}

// --- Example 1: no \end → content above stays out, everything below wraps ---
eq(
  'no-\\end wraps to end of block, preserves lines above the tag',
  wrap('list a\nlist b\n#Caution\nTrap line one\nCN III palsy tail'),
  'list a\nlist b\n#+BEGIN_CAUTION\nTrap line one\nCN III palsy tail\n#+END_CAUTION',
)

// --- Example 2: \end closes early, tail text stays normal ---
eq(
  '\\end closes the admonition; trailing text stays outside',
  wrap("#Note\nCholinergic drugs are the mainstay\n\\end\nwhen you make a mistake don't panic"),
  "#+BEGIN_NOTE\nCholinergic drugs are the mainstay\n#+END_NOTE\nwhen you make a mistake don't panic",
)

// --- Example 3: inline trailing text after the tag on the same line ---
eq(
  'inline body after the tag is pushed onto its own line',
  wrap('#Tip use spaced repetition\nand active recall'),
  '#+BEGIN_TIP\nuse spaced repetition\nand active recall\n#+END_TIP',
)

// --- Case-insensitive tag id: #warning / #Warning / #WARNING all match ---
eq('mixed-case #Warning classifies native', classify('Warning')?.keyword, 'WARNING')
eq('upper-case #WARNING classifies native', classify('WARNING')?.keyword, 'WARNING')
eq(
  'capitalized config key still resolves native keyword',
  classifyTag('note', buildRuntimeConfig({ admonitions: { Note: { tag: 'note', label: 'Note', native: true } } }))?.nonNative,
  false,
)

// --- Detection edges ---
eq('non-callout tag yields no opener', earliest(findLiteralOpeners('just #random text', classify)), null)
eq(
  'already-wrapped content yields no literal opener (idempotent)',
  findLiteralOpeners('#+BEGIN_CAUTION\nbody\n#+END_CAUTION', classify),
  [],
)
eq(
  'earliest opener wins when two callouts are present',
  earliest(findLiteralOpeners('#note alpha\n#tip beta', classify))?.keyword,
  'NOTE',
)

// --- Non-native tags (v2): wrap into a SEMANTIC host with a **Label** marker ---
eq(
  'non-native faq wraps into NOTE host with a **FAQ** marker (no #tag)',
  wrap('#faq What is X?\nThe answer is Y'),
  '#+BEGIN_NOTE\n**FAQ**\nWhat is X?\nThe answer is Y\n#+END_NOTE',
)
eq(
  'non-native danger maps to the WARNING host (semantic mapping)',
  (() => {
    const o = earliest(findLiteralOpeners('#danger watch out', classify))!
    return { tag: o.tag, keyword: o.keyword, nonNative: o.nonNative, label: o.label }
  })(),
  { tag: 'danger', keyword: 'WARNING', nonNative: true, label: 'Danger' },
)
eq(
  'native opener stays native (no marker, no overlay)',
  earliest(findLiteralOpeners('#caution x', classify))?.nonNative,
  false,
)
eq(
  'non-native src defaults to the NOTE host and respects \\end',
  wrap('#src inline code\nmore\n\\end\nnext task'),
  '#+BEGIN_NOTE\n**Src**\ninline code\nmore\n#+END_NOTE\nnext task',
)
eq(
  'detectLabelTag reverses a **Label** marker back to its tag',
  detectLabelTag('#+BEGIN_NOTE\n**FAQ**\nbody\n#+END_NOTE', config),
  'faq',
)

function has(label: string, haystack: string, needle: string): void {
  if (haystack.includes(needle)) {
    passed++
  } else {
    failed++
    console.error(`FAIL: ${label}\n  missing: ${needle}`)
  }
}
function lacks(label: string, haystack: string, needle: string): void {
  if (!haystack.includes(needle)) {
    passed++
  } else {
    failed++
    console.error(`FAIL: ${label}\n  should not contain: ${needle}`)
  }
}

const hintCss = generateOverlayCSS(new Map([['u1', 'hint']]), config)
has('hint overlay hides body until hover', hintCss, ':not(.admonition-revealed) > .admonition-icon + div > *')
has('hint overlay shows reveal caption', hintCss, 'click to reveal')

const faqCss = generateOverlayCSS(new Map([['u1', 'faq']]), config)
lacks('faq (non-collapsed) has no reveal caption', faqCss, 'click to reveal')

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) Deno.exit(1)
