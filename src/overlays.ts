/**
 * Non-native callout tags (v2, — rich overlay).
 * These names have no native Logseq admonition. We wrap them into a semantically-close native host (see callouts.ts HOST_KEYWORD_MAP) with a visible `**Label**` marker, then override — per block — the CSS variables that styles.ts exposes on `.admonitionblock`, giving each tag its own color + icon.
 * Pure module — no Logseq runtime, so it stays unit-testable. 
 * Glyphs are Tabler icon code points (the icon font Logseq bundles); the choices mirror the conventional callout icons.
 */

/** Escape an inline SVG for embedding in a CSS `url("data:image/svg+xml;utf8,...")` mask. */
function encodeSvgForMask(svg: string): string {
  return svg
    .replace(/"/g, `'`)
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E')
    .replace(/#/g, '%23')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
}

export interface NonNativeDef {
  /** Badge text shown at the top of the box, e.g. "FAQ". Also the re-detect marker. */
  label: string
  color: ColorGroup
  /** Tabler-icons codepoint (hex, no `\`). Ignored if `svg` is set. */
  glyph?: string
  /** Font-family for the glyph. Defaults to `tabler-icons`; override for non-Tabler unicode chars. */
  iconFont?: string
  /** Inline SVG string — used as a mask-image, immune to Logseq's font version. Takes precedence over `glyph`. */
  svg?: string
  /** Hide the body until hovered/tapped; the box collapses to a `Label · hover to reveal` bar. */
  collapsed?: boolean
}

export type ColorGroup =
  | 'blue'
  | 'green'
  | 'teal'
  | 'orange'
  | 'hint'

/**
 * Color groups mapped to Logseq's Radix color tokens.
 * Each group defines CSS values using the --rx-* scale (01–12).
 */
export interface ColorTokens {
  bg: string
  border: string
  text: string
  textDark: string
  badge: string
}

export const COLOR_GROUPS: Record<ColorGroup, ColorTokens> = {
  blue: {
    bg: 'var(--rx-blue-04-alpha, rgba(96, 165, 250, 0.15))',
    border: 'var(--rx-blue-08, #2563eb)',
    text: 'var(--rx-blue-11, #1d4ed8)',
    textDark: 'var(--rx-blue-09, #60a5fa)',
    badge: 'var(--rx-blue-05-alpha, rgba(96, 165, 250, 0.25))',
  },
  green: {
    bg: 'var(--rx-green-04-alpha, rgba(74, 222, 128, 0.15))',
    border: 'var(--rx-green-08, #16a34a)',
    text: 'var(--rx-green-11, #15803d)',
    textDark: 'var(--rx-green-09, #4ade80)',
    badge: 'var(--rx-green-05-alpha, rgba(74, 222, 128, 0.25))',
  },
  teal: {
    bg: 'var(--rx-teal-04-alpha, rgba(45, 212, 191, 0.15))',
    border: 'var(--rx-teal-08, #0d9488)',
    text: 'var(--rx-teal-11, #0f766e)',
    textDark: 'var(--rx-teal-09, #2dd4bf)',
    badge: 'var(--rx-teal-05-alpha, rgba(45, 212, 191, 0.25))',
  },
  orange: {
    bg: 'var(--rx-orange-04-alpha, rgba(251, 146, 60, 0.15))',
    border: 'var(--rx-orange-08, #ea580c)',
    text: 'var(--rx-orange-11, #c2410c)',
    textDark: 'var(--rx-orange-09, #fb923c)',
    badge: 'var(--rx-orange-05-alpha, rgba(251, 146, 60, 0.25))',
  },
  // Custom dark-amber for #hint — the user-picked #9a6304 accent.
  hint: {
    bg: 'rgba(154, 99, 4, 0.10)',
    border: '#9a6304',
    text: '#9a6304',
    textDark: '#d4a34b',
    badge: 'rgba(154, 99, 4, 0.20)',
  },
}

export const NON_NATIVE: Record<string, NonNativeDef> = {
  faq:       { label: 'FAQ',       color: 'blue', glyph: 'f89c' }, // bolt
  danger:    { label: 'Danger',    color: 'orange', glyph: 'f292' }, //skull
  attention: { label: 'Attention', color: 'green', glyph: 'f819' }, // bell-ringing
  src:       { label: 'Src',       color: 'teal', glyph: 'ebb2' }, // terminal
  hint: {
    label: 'Hint',
    color: 'hint',
    collapsed: true,
    // Tabler thinking-high — inlined so it renders regardless of Logseq's font version.
    svg: `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path stroke='none' d='M0 0h24v24H0z' fill='none'/><path d='M17 21v-1.25c0 -2.311 .778 -1.92 2.244 -3.749a8 8 0 1 0 -14.244 -5.001q 0 .25 -1.876 3.518a1 1 0 0 0 .876 1.482h2v3a2 2 0 0 0 2 2h3'/><path d='M9 11a4 4 0 1 0 8 0a4 4 0 1 0 -8 0'/></svg>`,
  },
}

export function isNonNative(name: string): boolean {
  return name.trim().toLowerCase() in NON_NATIVE
}

/**
 * Reverse-detect a non-native tag from its `**Label**` marker in raw content.
 * Used to rebuild overlays after a reload (the tag itself is gone post-wrap).
 */
export function detectLabelTag(raw: string): string | null {
  const lower = raw.toLowerCase()
  for (const [tag, def] of Object.entries(NON_NATIVE)) {
    if (lower.includes(`**${def.label.toLowerCase()}**`)) return tag
  }
  return null
}

/**
 * Per-block CSS overriding the native admonition's variables + icon for every
 * decorated (uuid -> non-native tag) block. Regenerated on each scan. Colors
 * come from the tag's COLOR_GROUPS tokens (Radix --rx-* scale, light/dark aware).
 */
export function generateOverlayCSS(decorated: Map<string, string>): string {
  const rules: string[] = []

  for (const [uuid, tag] of decorated) {
    const def = NON_NATIVE[tag]
    if (!def) continue
    const c = COLOR_GROUPS[def.color]

    const adm = `.ls-block[blockid="${uuid}"] .admonitionblock`

    rules.push(`
${adm} {
  --admonition-bg: ${c.bg};
  --admonition-color: ${c.text};
  --admonition-accent-color: ${c.border};
  --admonition-element-bg: ${c.badge};
}
html.dark ${adm} {
  --admonition-color: ${c.textDark};
}
/* swap the native host icon for this tag's icon */
${adm} > .admonition-icon > svg { display: none !important; }
${adm} > .admonition-icon::after {
${def.svg
  ? `  content: "";
  display: inline-block;
  width: 1.15em;
  height: 1.15em;
  background-color: var(--admonition-color);
  -webkit-mask: url("data:image/svg+xml;utf8,${encodeSvgForMask(def.svg)}") no-repeat center / contain;
          mask: url("data:image/svg+xml;utf8,${encodeSvgForMask(def.svg)}") no-repeat center / contain;`
  : `  content: "\\${def.glyph ?? 'ea51'} ";
  font-family: ${def.iconFont ?? '"tabler-icons"'};
  font-size: 1.15em;
  color: var(--admonition-color);`}
}
/* hide the host's native type label — this block's label is its **${def.label}** marker */
${adm} > .admonition-icon + div::before { content: none; }
/* Bump the **${def.label}** marker line so it reads as a heading above the body.
   Wide selector net for Logseq DB's varying wrappers around the leading strong. */
${adm} .admonition-icon + div > *:first-child,
${adm} .admonition-icon + div > *:first-child > strong:first-child,
${adm} .admonition-icon + div > strong:first-child,
${adm} .admonition-icon + div > p:first-child > strong:first-child {
  font-size: 1.35em !important;
  line-height: 1.3 !important;
  margin-bottom: .35em !important;
}
${def.collapsed ? `
/* collapsed until clicked: hide the body, show a caption in the label slot.
   The .admonition-revealed class is toggled by a click handler in index.ts. */
${adm} { cursor: pointer; }
${adm}:not(.admonition-revealed) > .admonition-icon + div > * { display: none !important; }
${adm}:not(.admonition-revealed) > .admonition-icon + div::before {
  content: "${def.label} \\00b7 click to reveal";
  margin-bottom: 0 !important;
}
` : ''}`)
  }

  return rules.join('\n')
}
