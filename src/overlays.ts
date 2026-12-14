/**
 * Per-block CSS overlays for non-native admonitions.
 *
 * Non-native tags are wrapped into a native host (NOTE/TIP/etc.) and then
 * recolored + re-iconed per-block via injected CSS that overrides the
 * `.admonitionblock` custom properties. All definitions now come from the
 * RuntimeConfig built by settings.ts — no hardcoded tag lists here.
 */
import type { RuntimeConfig } from './settings'
import { encodeSvgForMask } from './settings'

/**
 * Reverse-detect a non-native tag from its `**Label**` marker in raw content.
 * Used to rebuild overlays after a reload (the tag itself is gone post-wrap).
 */
export function detectLabelTag(raw: string, config: RuntimeConfig): string | null {
  const lower = raw.toLowerCase()
  for (const [tag, info] of config.nonNativeTypes) {
    if (lower.includes(`**${info.entry.label.toLowerCase()}**`)) return tag
  }
  return null
}

/**
 * Per-block CSS overriding the native host's variables + icon for every
 * decorated (uuid → non-native tag) block. Regenerated on each scan.
 */
export function generateOverlayCSS(
  decorated: Map<string, string>,
  config: RuntimeConfig,
): string {
  const rules: string[] = []

  for (const [uuid, tag] of decorated) {
    const info = config.nonNativeTypes.get(tag)
    if (!info) continue
    const { entry, colors: c } = info
    const font = entry.font || config.globalFont
    const fontSize = entry.fontSize || config.globalFontSize

    const adm = `.ls-block[blockid="${uuid}"] .admonitionblock`
    const isGlyphSvg = entry.glyph?.trimStart().startsWith('<')

    rules.push(`
${adm} {
  --admonition-bg: ${c.bg};
  --admonition-color: ${c.text};
  --admonition-accent-color: ${c.border};
  --admonition-element-bg: ${c.badge};
  --admonition-font-family: ${font};
  --admonition-font-size: ${fontSize};
}
html.dark ${adm} {
  --admonition-color: ${c.textDark};
}
${adm} > .admonition-icon > svg { display: none !important; }
${adm} > .admonition-icon::after {
${isGlyphSvg
    ? `  content: "";
  display: inline-block;
  width: 1.15em;
  height: 1.15em;
  background-color: var(--admonition-color);
  -webkit-mask: url("data:image/svg+xml;utf8,${encodeSvgForMask(entry.glyph!)}") no-repeat center / contain;
          mask: url("data:image/svg+xml;utf8,${encodeSvgForMask(entry.glyph!)}") no-repeat center / contain;`
    : `  content: "\\${entry.glyph ?? 'ea51'}";
  font-family: ${entry.iconFont ?? '"tabler-icons"'};
  font-size: 1.15em;
  color: var(--admonition-color);`}
}
${adm} > .admonition-icon + div::before { content: none; }
${adm} .admonition-icon + div > *:first-child,
${adm} .admonition-icon + div > *:first-child > strong:first-child,
${adm} .admonition-icon + div > strong:first-child,
${adm} .admonition-icon + div > p:first-child > strong:first-child {
  font-size: 1.35em !important;
  line-height: 1.3 !important;
  margin-bottom: .35em !important;
}
${entry.collapsed ? `
${adm} { cursor: pointer; }
${adm}:not(.admonition-revealed) > .admonition-icon + div > * { display: none !important; }
${adm}:not(.admonition-revealed) > .admonition-icon + div::before {
  content: "${entry.label} \\00b7 click to reveal";
  margin-bottom: 0 !important;
}
` : ''}`)
  }

  return rules.join('\n')
}
