/**
 * Admonition CSS generator, driven by RuntimeConfig.
 *
 * Produces the base `.admonitionblock` styles plus per-type color / font /
 * glyph overrides. Native colors are derived from each type's hex accent via
 * hexToColorTokens; special types (example, verse) keep their structural
 * styling but honor font / color overrides from settings.
 */
import type { RuntimeConfig, NativeTypeInfo } from './settings'
import { encodeSvgForMask } from './settings'

function glyphCSS(entry: { glyph?: string; iconFont?: string }): string {
  if (!entry.glyph) return ''
  const isSvg = entry.glyph.trimStart().startsWith('<')
  if (isSvg) {
    return `  content: "";
  display: inline-block;
  width: 1.15em;
  height: 1.15em;
  background-color: var(--admonition-color);
  -webkit-mask: url("data:image/svg+xml;utf8,${encodeSvgForMask(entry.glyph)}") no-repeat center / contain;
          mask: url("data:image/svg+xml;utf8,${encodeSvgForMask(entry.glyph)}") no-repeat center / contain;`
  }
  return `  content: "\\${entry.glyph}";
  font-family: ${entry.iconFont ?? '"tabler-icons"'};
  font-size: 1.15em;
  color: var(--admonition-color);`
}

export function generateAdmonitionCSS(config: RuntimeConfig): string {
  const parts: string[] = []

  // ── Base styles ──
  parts.push(`
.admonitionblock {
  --admonition-bg: var(--rx-gray-04);
  --admonition-color: inherit;
  --admonition-accent-color: var(--rx-gray-07);
  --admonition-element-bg: var(--rx-gray-05);
  --admonition-font-size: ${config.globalFontSize};
  --admonition-font-family: ${config.globalFont};

  padding: .8em 1.2em;
  border-radius: var(--ls-border-radius-low);
  background-color: var(--admonition-bg);
  color: var(--admonition-color);
  font-family: var(--admonition-font-family) !important;
}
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

.admonitionblock > .admonition-icon + div::before {
  display: block;
  color: var(--admonition-accent-color);
  text-transform: uppercase;
  font-size: .80em;
  font-weight: 700;
  letter-spacing: .05em;
  margin-bottom: .25em;
}`)

  // ── Per native type: colors, label, font, glyph ──
  const ADMONITION_TYPES = ['NOTE', 'TIP', 'PINNED', 'IMPORTANT', 'WARNING', 'CAUTION']

  for (const kw of ADMONITION_TYPES) {
    const info = config.nativeByKeyword.get(kw)
    if (!info) continue
    const cls = kw.toLowerCase()
    const { entry, colors } = info

    if (colors) {
      parts.push(`
.admonitionblock.${cls} {
  --admonition-bg: ${colors.bg};
  --admonition-color: ${colors.text};
  --admonition-accent-color: ${colors.border};
  --admonition-element-bg: ${colors.badge};
}
html.dark .admonitionblock.${cls} {
  --admonition-color: ${colors.textDark};
}`)
    }

    if (entry.font || entry.fontSize) {
      const fontLine = entry.font ? `  --admonition-font-family: ${entry.font};\n` : ''
      const sizeLine = entry.fontSize ? `  --admonition-font-size: ${entry.fontSize};\n` : ''
      parts.push(`.admonitionblock.${cls} {\n${fontLine}${sizeLine}}`)
    }

    parts.push(`.admonitionblock.${cls} > .admonition-icon + div::before { content: "${entry.label}"; }`)

    if (entry.glyph) {
      parts.push(`
.admonitionblock.${cls} > .admonition-icon > svg { display: none !important; }
.admonitionblock.${cls} > .admonition-icon::after {
${glyphCSS(entry)}
}`)
    }
  }

  // ── EXAMPLE ──
  const exInfo = config.nativeByKeyword.get('EXAMPLE')
  const exFont = exInfo?.entry.font
    || '"CodeNewRoman Nerd Font Mono", "CodeNewRoman NFM", ui-monospace, "SF Mono", Menlo, Consolas, monospace'
  const exColors = exInfo?.colors

  parts.push(`
div.example,
.example-block,
.admonitionblock.example {
  background-color: ${exColors?.bg ?? 'var(--rx-gray-03)'};
  border: 1px solid ${exColors?.border ?? 'var(--rx-gray-06)'};
  border-radius: var(--ls-border-radius-low);
  padding: .8em 1.2em;
  margin: .4em 0;
  font-family: ${exFont} !important;
  color: ${exColors?.text ?? 'var(--rx-gray-12)'};
}
html.dark div.example,
html.dark .example-block,
html.dark .admonitionblock.example {
  background-color: ${exColors ? exColors.bg : 'var(--rx-gray-04)'};
  border-color: ${exColors?.border ?? 'var(--rx-gray-07)'};
  ${exColors ? `color: ${exColors.textDark};` : ''}
}
div.example :where(pre, code, p, span),
.example-block :where(pre, code, p, span),
.admonitionblock.example :where(pre, code, p, span) {
  font-family: inherit !important;
  background: transparent !important;
}`)

  // ── VERSE ──
  const vrInfo = config.nativeByKeyword.get('VERSE')
  const vrFont = vrInfo?.entry.font || '"Luminari", "Papyrus", "Copperplate", serif'
  const vrBorder = vrInfo?.colors?.border ?? 'var(--rx-gray-09, #6b6b6b)'

  parts.push(`
div.verse,
.verse-block,
.admonitionblock.verse {
  position: relative;
  background: transparent;
  padding: 1.6em 2em;
  margin: .6em 0;
  font-family: ${vrFont};
  font-size: 1.05em;
  line-height: 1.65;
  border: 1px solid ${vrBorder};
  outline: 3px double ${vrBorder};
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
  color: ${vrBorder};
  opacity: .7;
  pointer-events: none;
}
div.verse::before,
.verse-block::before,
.admonitionblock.verse::before {
  content: "\\2766";
  top: -.15em;
  left: .4em;
  background: var(--ls-primary-background-color, var(--rx-gray-01, #fff));
  padding: 0 .25em;
}
div.verse::after,
.verse-block::after,
.admonitionblock.verse::after {
  content: "\\2766";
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
}`)

  return parts.join('\n')
}
