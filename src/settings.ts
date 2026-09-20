/**
 * Plugin settings: schema, defaults, color derivation, and runtime config builder.
 *
 * The user edits a JSON object in Logseq's settings panel. Each key is an
 * internal ID; properties per entry control the tag trigger, display label,
 * color, glyph, font, and behavior. `buildRuntimeConfig()` merges user edits
 * with defaults and produces the lookup maps every other module consumes.
 */

// ── Types ────────────────────────────────────────────────

export interface AdmonitionEntry {
  tag: string
  label: string
  color?: string
  /** Tabler-icons codepoint (e.g. "f89c") OR inline SVG (starts with "<"). */
  glyph?: string
  /** CSS font-family override (blank → global default). */
  font?: string
  /** CSS font-size override (blank → global default). */
  fontSize?: string
  /** Native host keyword for non-native / custom types. */
  host?: string
  /** Hide body until clicked. */
  collapsed?: boolean
  /** True for built-in Logseq admonition keywords. */
  native?: boolean
  /** Font family for the glyph codepoint (default: tabler-icons). */
  iconFont?: string
}

export interface ColorTokens {
  bg: string
  border: string
  text: string
  textDark: string
  badge: string
}

export interface NativeTypeInfo {
  keyword: string
  entry: AdmonitionEntry
  colors?: ColorTokens
}

export interface NonNativeTypeInfo {
  entry: AdmonitionEntry
  colors: ColorTokens
}

export interface RuntimeConfig {
  globalFont: string
  globalFontSize: string
  /** tag name → native type info. */
  nativeTypes: Map<string, NativeTypeInfo>
  /** keyword → native type info (for CSS generation). */
  nativeByKeyword: Map<string, NativeTypeInfo>
  /** tag name → non-native type info. */
  nonNativeTypes: Map<string, NonNativeTypeInfo>
  /** All registered tag names. */
  allTags: string[]
  /** Internal IDs of all registered types (for orphan page cleanup). */
  allIds: string[]
}

// ── Color conversion ─────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace(/^#/, '')
  const full = h.length === 3
    ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
    : h
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ]
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  let h = 0, s = 0
  const l = (max + min) / 2
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6
    else if (max === g) h = ((b - r) / d + 2) / 6
    else h = ((r - g) / d + 4) / 6
  }
  return [h * 360, s * 100, l * 100]
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h /= 360; s /= 100; l /= 100
  if (s === 0) {
    const v = Math.round(l * 255)
    return [v, v, v]
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ]
}

function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map(v =>
    Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'),
  ).join('')
}

function isValidHex(hex: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex)
}

/**
 * Derive a full 5-token palette from a single hex accent color.
 * Light-mode text is darkened for readability; dark-mode text is lightened.
 */
export function hexToColorTokens(hex: string): ColorTokens {
  if (!isValidHex(hex)) hex = '#6b7280'
  const [r, g, b] = hexToRgb(hex)
  const [h, s, l] = rgbToHsl(r, g, b)

  const textL = Math.max(20, Math.min(45, l > 45 ? l - 10 : l))
  const [tr, tg, tb] = hslToRgb(h, s, textL)

  const darkL = Math.max(55, Math.min(80, l < 55 ? l + 20 : l))
  const [dr, dg, db] = hslToRgb(h, s, darkL)

  return {
    bg: `rgba(${r}, ${g}, ${b}, 0.15)`,
    border: hex,
    text: rgbToHex(tr, tg, tb),
    textDark: rgbToHex(dr, dg, db),
    badge: `rgba(${r}, ${g}, ${b}, 0.25)`,
  }
}

// ── SVG mask encoding (shared by overlays + styles) ──────

export function encodeSvgForMask(svg: string): string {
  return svg
    .replace(/"/g, `'`)
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E')
    .replace(/#/g, '%23')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
}

// ── Native keyword lookup ────────────────────────────────

export const NATIVE_KEYWORDS: Record<string, string> = {
  note: 'NOTE',
  tip: 'TIP',
  pinned: 'PINNED',
  important: 'IMPORTANT',
  warning: 'WARNING',
  caution: 'CAUTION',
  center: 'CENTER',
  example: 'EXAMPLE',
  verse: 'VERSE',
}

// ── Defaults ─────────────────────────────────────────────

const HINT_SVG = `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path stroke='none' d='M0 0h24v24H0z' fill='none'/><path d='M17 21v-1.25c0 -2.311 .778 -1.92 2.244 -3.749a8 8 0 1 0 -14.244 -5.001q 0 .25 -1.876 3.518a1 1 0 0 0 .876 1.482h2v3a2 2 0 0 0 2 2h3'/><path d='M9 11a4 4 0 1 0 8 0a4 4 0 1 0 -8 0'/></svg>`

export const DEFAULT_FONT =
  '"Andale Mono", "AndaleMono", ui-monospace, "SF Mono", Menlo, Consolas, monospace'
export const DEFAULT_FONT_SIZE = 'calc(.9em + 2px)'

export const DEFAULT_ADMONITIONS: Record<string, AdmonitionEntry> = {
  note:      { tag: 'note',      label: 'Note',      color: '#d97706', native: true },
  tip:       { tag: 'tip',       label: 'Tip',       color: '#0891b2', native: true },
  pinned:    { tag: 'pinned',    label: 'Pinned',    color: '#0d9488', native: true },
  important: { tag: 'important', label: 'Important', color: '#dc2626', native: true },
  warning:   { tag: 'warning',   label: 'Warning',   color: '#ea580c', native: true },
  caution:   { tag: 'caution',   label: 'Caution',   color: '#e11d48', native: true },
  center:    { tag: 'center',    label: 'Center',    native: true },
  example:   { tag: 'example',   label: 'Example',   native: true, font: '"CodeNewRoman Nerd Font Mono", "CodeNewRoman NFM", ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
  verse:     { tag: 'verse',     label: 'Verse',     native: true, font: '"Luminari", "Papyrus", "Copperplate", serif' },
  faq:       { tag: 'faq',       label: 'FAQ',       color: '#2563eb', glyph: 'f89c', host: 'NOTE' },
  danger:    { tag: 'danger',    label: 'Danger',    color: '#ea580c', glyph: 'f292', host: 'WARNING' },
  attention: { tag: 'attention', label: 'Attention', color: '#16a34a', glyph: 'f819', host: 'IMPORTANT' },
  src:       { tag: 'src',       label: 'Src',       color: '#0d9488', glyph: 'ebb2', host: 'NOTE' },
  hint:      { tag: 'hint',      label: 'Hint',      color: '#9a6304', glyph: HINT_SVG, host: 'TIP', collapsed: true },
}

// ── Settings schema ──────────────────────────────────────

export const SETTINGS_SCHEMA = [
  {
    key: 'heading_appearance',
    type: 'heading' as const,
    title: 'Default Appearance',
    description: 'Global font and size for all admonition boxes.',
    default: '',
  },
  {
    key: 'defaultFontFamily',
    type: 'string' as const,
    default: DEFAULT_FONT,
    title: 'Default Font Family',
    description: 'CSS font-family stack. Per-type overrides (in the config below) take precedence.',
  },
  {
    key: 'defaultFontSize',
    type: 'string' as const,
    default: DEFAULT_FONT_SIZE,
    title: 'Default Font Size',
    description: 'CSS font-size value (e.g. "14px", "0.9em"). Per-type overrides take precedence.',
  },
  {
    key: 'heading_config',
    type: 'heading' as const,
    title: 'Admonition Types',
    description: 'Customize built-in admonitions or add your own.',
    default: '',
  },
  {
    key: 'admonitions',
    type: 'object' as const,
    default: DEFAULT_ADMONITIONS,
    title: 'Admonition Configuration',
    description: [
      'Each key is an internal ID. Properties per entry:',
      '• tag — hashtag trigger (e.g. "note", "spoiler")',
      '• label — display text (e.g. "Note", "Spoiler")',
      '• color — hex color (e.g. "#2563eb"); auto-derives the full palette',
      '• glyph — Tabler Icons codepoint (e.g. "f89c") or inline SVG (starts with "<")',
      '          Browse codepoints at tabler.io/icons',
      '• font — CSS font-family override (omit → global default)',
      '• fontSize — CSS font-size override (omit → global default)',
      '• host — native wrapper: NOTE / TIP / WARNING / CAUTION / IMPORTANT / PINNED',
      '         (required for non-native and custom entries)',
      '• collapsed — true to hide body until clicked',
      '• native — true marks a built-in Logseq keyword (do not set on custom entries)',
      '• iconFont — glyph font family (default: "tabler-icons")',
    ].join('\n'),
  },
]

// ── Config builder ───────────────────────────────────────

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function buildRuntimeConfig(
  settings?: Record<string, unknown> | null,
): RuntimeConfig {
  const globalFont = ((settings?.defaultFontFamily as string) || '').trim() || DEFAULT_FONT
  const globalFontSize = ((settings?.defaultFontSize as string) || '').trim() || DEFAULT_FONT_SIZE

  const raw = settings?.admonitions
  const admonitions: Record<string, AdmonitionEntry> =
    (raw && typeof raw === 'object' && !Array.isArray(raw))
      ? raw as Record<string, AdmonitionEntry>
      : DEFAULT_ADMONITIONS

  const nativeTypes = new Map<string, NativeTypeInfo>()
  const nativeByKeyword = new Map<string, NativeTypeInfo>()
  const nonNativeTypes = new Map<string, NonNativeTypeInfo>()
  const allTags: string[] = []
  const allIds: string[] = []

  for (const [id, entry] of Object.entries(admonitions)) {
    if (!entry || typeof entry !== 'object') continue
    const tag = ((entry.tag as string) ?? id).trim().toLowerCase()
    const label = (entry.label as string) ?? capitalize(tag)
    const merged: AdmonitionEntry = { ...entry, tag, label }

    allTags.push(tag)
    allIds.push(id)

    const nativeKw = NATIVE_KEYWORDS[id]
    if (merged.native && nativeKw) {
      const colors = merged.color ? hexToColorTokens(merged.color) : undefined
      const info: NativeTypeInfo = { keyword: nativeKw, entry: merged, colors }
      nativeTypes.set(tag, info)
      nativeByKeyword.set(nativeKw, info)
    } else {
      const color = merged.color ?? '#6b7280'
      const colors = hexToColorTokens(color)
      nonNativeTypes.set(tag, { entry: merged, colors })
    }
  }

  return { globalFont, globalFontSize, nativeTypes, nativeByKeyword, nonNativeTypes, allTags, allIds }
}
