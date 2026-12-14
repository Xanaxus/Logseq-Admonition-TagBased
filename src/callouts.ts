/**
 * Tag classification: is a name a native callout, a non-native callout, or neither?
 *
 * All lookups are driven by the RuntimeConfig built from user settings.
 * No hardcoded tag lists — the config is the single source of truth.
 */
import type { RuntimeConfig } from './settings'

export interface TagClass {
  /** Normalized (lowercased) tag name. */
  tag: string
  /** `#+BEGIN_<keyword>` to wrap with. */
  keyword: string
  /** True for non-native tags (overlay-recolored, label-marked). */
  nonNative: boolean
  /** Display label for non-native tags. */
  label?: string
}

/** Native `#+BEGIN_<X>` keyword for a tag name, or undefined. */
export function nativeKeyword(name: string, config: RuntimeConfig): string | undefined {
  return config.nativeTypes.get(name.trim().toLowerCase())?.keyword
}

/** Host keyword for a non-native tag (falls back to NOTE). */
export function hostKeywordFor(tag: string, config: RuntimeConfig): string {
  return config.nonNativeTypes.get(tag.toLowerCase())?.entry.host ?? 'NOTE'
}

/** Classify a tag name as native, non-native, or unknown (null). */
export function classifyTag(name: string, config: RuntimeConfig): TagClass | null {
  const tag = name.trim().toLowerCase()

  const native = config.nativeTypes.get(tag)
  if (native) return { tag, keyword: native.keyword, nonNative: false }

  const nonNative = config.nonNativeTypes.get(tag)
  if (nonNative) {
    return {
      tag,
      keyword: nonNative.entry.host ?? 'NOTE',
      nonNative: true,
      label: nonNative.entry.label,
    }
  }

  return null
}

/** True if the name is a registered non-native tag. */
export function isNonNative(name: string, config: RuntimeConfig): boolean {
  return config.nonNativeTypes.has(name.trim().toLowerCase())
}
