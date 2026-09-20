/**
 * Native-admonition CSS, injected by the plugin via logseq.provideStyle().
 *
 * This is the second half of the merge: the plugin rewrites a #tag into a
 * native `#+BEGIN_<TYPE>` block (see index.ts), and Logseq renders that as
 * `.admonitionblock.<type>`. This stylesheet themes those native blocks, so
 * the user does not have to install it as a separate custom.css / theme.
 *
 * Source: `logseq-db-admonitions.css` by sourcebert —
 * https://gist.github.com/sourcebert/cbeb4799cc8f0925f23f8f76471da288
 * The colors use Logseq DB graph Radix tokens (--rx-*), so they adapt to
 * light/dark.
 */
export const ADMONITION_CSS = `
/* Admonitions (injected by logseq-admonitions plugin) */
.admonitionblock {
  --admonition-bg: var(--rx-gray-04);
  --admonition-color: inherit;
  --admonition-accent-color: var(--rx-gray-07);
  --admonition-element-bg: var(--rx-gray-05);
  --admonition-font-size: calc(.9em + 2px);
  --admonition-font-family: "Andale Mono", "AndaleMono",
                            ui-monospace, "SF Mono", Menlo, Consolas, monospace;

  padding: .8em 1.2em;
  border-radius: var(--ls-border-radius-low);
  background-color: var(--admonition-bg);
  color: var(--admonition-color);
  font-family: var(--admonition-font-family) !important;
}
/* Beat Logseq's own font on inner nodes so the whole box reads as one voice. */
.admonitionblock :where(pre, code, p, span, strong, em, li) {
  font-family: var(--admonition-font-family) !important;
}

.admonitionblock > .admonition-icon {
  color: var(--admonition-color);
  border-right: .15em solid var(--admonition-accent-color);
}

.admonitionblock > .admonition-icon > svg {
  color: inherit !important;
}

.admonitionblock > .admonition-icon > svg :where(path, circle, rect, polygon) {
  fill: currentColor !important;
}

.admonitionblock > .admonition-icon + div {
  font-size: var(--admonition-font-size);
  line-height: 1.45;
}

.admonitionblock > .admonition-icon + div :where(.is-paragraph, p, li) {
  color: inherit;
}

.admonitionblock > .admonition-icon + div :where(ul) {
  list-style-type: disc;
}

.admonitionblock > .admonition-icon + div > :where(ul, ol) {
  margin-block: 1em;
}

.admonitionblock > .admonition-icon + div :where(li > p) {
  margin-block: 0;
}

.admonitionblock > .admonition-icon + div :where(:not(pre) > code) {
  background-color: var(--admonition-element-bg);
  color: inherit;
}

.admonitionblock.note {
  --admonition-bg: var(--rx-amber-03);
  --admonition-color: var(--rx-amber-09);
  --admonition-accent-color: var(--rx-amber-08);
  --admonition-element-bg: var(--rx-amber-05);
}

.admonitionblock.tip {
  --admonition-bg: var(--rx-cyan-03);
  --admonition-color: var(--rx-cyan-09);
  --admonition-accent-color: var(--rx-cyan-08);
  --admonition-element-bg: var(--rx-cyan-05);
}

.admonitionblock.pinned {
  --admonition-bg: var(--rx-teal-03);
  --admonition-color: var(--rx-teal-09);
  --admonition-accent-color: var(--rx-teal-08);
  --admonition-element-bg: var(--rx-teal-05);
}

.admonitionblock.important {
  --admonition-bg: var(--rx-red-03);
  --admonition-color: var(--rx-red-09);
  --admonition-accent-color: var(--rx-red-08);
  --admonition-element-bg: var(--rx-red-05);
}

.admonitionblock.warning {
  --admonition-bg: var(--rx-orange-05);
  --admonition-color: var(--rx-orange-09);
  --admonition-accent-color: var(--rx-orange-09);
  --admonition-element-bg: var(--rx-orange-07);
}

.admonitionblock.caution {
  --admonition-bg: var(--rx-tomato-05);
  --admonition-color: var(--rx-tomato-09);
  --admonition-accent-color: var(--rx-tomato-09);
  --admonition-element-bg: var(--rx-tomato-07);
}

/* Type label — a small uppercase heading at the top of each native box. */
.admonitionblock > .admonition-icon + div::before {
  display: block;
  color: var(--admonition-accent-color);
  text-transform: uppercase;
  font-size: .80em;
  font-weight: 700;
  letter-spacing: .05em;
  margin-bottom: .25em;
}
.admonitionblock.note > .admonition-icon + div::before { content: "Note"; }
.admonitionblock.tip > .admonition-icon + div::before { content: "Tip"; }
.admonitionblock.pinned > .admonition-icon + div::before { content: "Pinned"; }
.admonitionblock.important > .admonition-icon + div::before { content: "Important"; }
.admonitionblock.warning > .admonition-icon + div::before { content: "Warning"; }
.admonitionblock.caution > .admonition-icon + div::before { content: "Caution"; }

/* ── EXAMPLE ─────────────────────────────────────────────
   Grey tint + CodeNewRoman Nerd Font Mono. Logseq renders #+BEGIN_EXAMPLE
   as <div class="example"> via the generic Custom-block branch (block.cljs). */
div.example,
.example-block,
.admonitionblock.example {
  background-color: var(--rx-gray-03);
  border: 1px solid var(--rx-gray-06);
  border-radius: var(--ls-border-radius-low);
  padding: .8em 1.2em;
  margin: .4em 0;
  font-family: "Noteworthy", "Noteworthy Light", "Bradley Hand",
               "Marker Felt", "Comic Sans MS", cursive !important;
  color: var(--rx-gray-12);
}
html.dark div.example,
html.dark .example-block,
html.dark .admonitionblock.example {
  background-color: var(--rx-gray-04);
  border-color: var(--rx-gray-07);
}
/* Beat Logseq's inner <pre>/<code> font — they otherwise inherit
   --ls-font-family or a code-font var at higher specificity. */
div.example :where(pre, code, p, span),
.example-block :where(pre, code, p, span),
.admonitionblock.example :where(pre, code, p, span) {
  font-family: inherit !important;
  background: transparent !important;
}

/* ── VERSE ─────────────────────────────────────────────
   No tint, Luminari, decorative double frame with corner fleurons.
   Logseq renders #+BEGIN_VERSE as <div class="verse">. */
div.verse,
.verse-block,
.admonitionblock.verse {
  position: relative;
  background: transparent;
  padding: 1.6em 2em;
  margin: .6em 0;
  font-family: "Luminari", "Papyrus", "Copperplate", serif;
  font-size: 1.05em;
  line-height: 1.65;
  border: 1px solid var(--rx-gray-09, #6b6b6b);
  outline: 3px double var(--rx-gray-09, #6b6b6b);
  outline-offset: 4px;
  border-radius: 2px;
}
div.verse::before,
div.verse::after,
.verse-block::before,
.verse-block::after,
.admonitionblock.verse::before,
.admonitionblock.verse::after {
  position: absolute;
  font-family: "Luminari", serif;
  font-size: 1.6em;
  line-height: 1;
  color: var(--rx-gray-10, #6b6b6b);
  opacity: .7;
  pointer-events: none;
}
div.verse::before,
.verse-block::before,
.admonitionblock.verse::before {
  content: "❦";
  top: -.15em;
  left: .4em;
  background: var(--ls-primary-background-color, var(--rx-gray-01, #fff));
  padding: 0 .25em;
}
div.verse::after,
.verse-block::after,
.admonitionblock.verse::after {
  content: "❦";
  bottom: -.55em;
  right: .4em;
  background: var(--ls-primary-background-color, var(--rx-gray-01, #fff));
  padding: 0 .25em;
}
div.verse :where(pre, p),
.verse-block :where(pre, p),
.admonitionblock.verse :where(pre, p) {
  font-family: inherit;
  background: transparent;
  white-space: pre-wrap;
}
`
