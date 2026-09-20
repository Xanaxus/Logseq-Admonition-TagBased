import '@logseq/libs'
import { CALLOUTS, classifyTag, type TagClass } from './callouts'
import { ADMONITION_CSS } from './styles'
import {
  buildWrapped,
  earliest,
  findLiteralOpeners,
  REF_RE,
  type Opener,
} from './transform'
import { detectLabelTag, generateOverlayCSS, NON_NATIVE } from './overlays'

/**
 * logseq-admonitions
 *
 * Watches blocks for a callout tag and rewrites it, in place, into a native
 * Logseq admonition:
 *
 *     #Caution                 #+BEGIN_CAUTION
 *     Trap line one     ->      Trap line one
 *     \end                      #+END_CAUTION
 *     tail text                 tail text
 *
 * Rules:
 *   - The tag opens the admonition (replaced by `#+BEGIN_<TYPE>`).
 *   - A standalone `\end` line closes it (replaced by `#+END_<TYPE>`).
 *   - With no `\end`, the admonition runs to the end of the block.
 *   - Content ABOVE the tag stays outside the admonition.
 *
 * The native block is then themed by the injected CSS (see styles.ts).
 */

const DEBUG = true
function dbg(...args: unknown[]): void {
  if (DEBUG) console.log('[admonition]', ...args)
}

// === tag-ref resolution ===

/** Lowercased title of a class/page referenced by uuid, cached for the session. */
const titleCache = new Map<string, string | null>()

/** uuid -> non-native tag name, for per-block CSS overlays. Rebuilt each scan. */
const decorated = new Map<string, string>()

/** uuids of blocks whose tag is `collapsed` — the click handler reveals only these. */
const collapsedUuids = new Set<string>()

/** Recompute `collapsedUuids` from the current `decorated` map. */
function recomputeCollapsed(): void {
  collapsedUuids.clear()
  for (const [uuid, tag] of decorated) {
    if (NON_NATIVE[tag]?.collapsed) collapsedUuids.add(uuid)
  }
}

/**
 * Toggle-on-click for collapsed admonitions. Blocks live in the Logseq app
 * document (the plugin runs in an iframe, so we reach it via top/parent). Logseq
 * enters edit mode on **mousedown**, before `click` fires — so we intercept
 * mousedown in the capture phase and `preventDefault()` it, which both blocks
 * the edit and lets us toggle `.admonition-revealed`. Clicking the icon toggles
 * it back. The class lives on the DOM node, so a re-render re-collapses it.
 */
function installRevealHandler(): void {
  const docs: Document[] = []
  try {
    const appDoc = (top as (Window & typeof globalThis) | null)?.document ?? parent.document
    if (appDoc) docs.push(appDoc)
  } catch {
    /* cross-origin — fall back to our own document below */
  }
  // Also bind our own document: harmless if blocks aren't here, a safety net if
  // top/parent access is blocked.
  if (!docs.includes(document)) docs.push(document)

  const onDown = (e: Event) => {
    const t = e.target as HTMLElement | null
    if (!t || typeof t.closest !== 'function') return
    const lsBlock = t.closest('.ls-block[blockid]') as HTMLElement | null
    if (!lsBlock) return
    const uuid = lsBlock.getAttribute('blockid')
    if (!uuid || !collapsedUuids.has(uuid)) return
    const adm = lsBlock.querySelector('.admonitionblock') as HTMLElement | null
    // Guard: the admonition must belong to THIS block, not a nested child.
    if (!adm || adm.closest('.ls-block[blockid]') !== lsBlock) return
    const onIcon = !!t.closest('.admonition-icon')
    const revealed = adm.classList.contains('admonition-revealed')
    // When open, let normal interaction (text select / edit) through — only the
    // icon re-collapses it.
    if (revealed && !onIcon) return
    // Block Logseq's edit-on-mousedown and toggle instead.
    e.preventDefault()
    e.stopPropagation()
    adm.classList.toggle('admonition-revealed')
  }

  for (const d of docs) {
    d.addEventListener('mousedown', onDown, true)
    // Some Logseq builds fire edit on pointerdown; cover both.
    d.addEventListener('pointerdown', onDown, true)
  }
  dbg('installRevealHandler: click-to-reveal armed on', docs.length, 'document(s)')
}

async function resolveRefTitle(uuid: string): Promise<string | null> {
  const cached = titleCache.get(uuid)
  if (cached) return cached // only successful resolutions are cached

  // Resolve a #[[uuid]] ref to its title. Tags in DB graphs are *classes*
  // (e.g. user.class/Tip), so getBlock is tried first; getPage is the fallback.
  // Independent try/catch so one failing API doesn't skip the other.
  let blockTitle: string | null = null
  let pageTitle: string | null = null
  try {
    const block = await logseq.Editor.getBlock(uuid)
    blockTitle = (block?.title as string | undefined) ?? null
  } catch (e) {
    dbg('  getBlock error for', uuid, e)
  }
  try {
    const page = await logseq.Editor.getPage(uuid)
    pageTitle = (page?.originalName as string | undefined) ?? (page?.name as string | undefined) ?? null
  } catch (e) {
    dbg('  getPage error for', uuid, e)
  }

  const title = blockTitle ?? pageTitle
  if (DEBUG) dbg('  resolveRefTitle', uuid, '=> block:', JSON.stringify(blockTitle), 'page:', JSON.stringify(pageTitle))

  const norm = title ? title.toLowerCase() : null
  if (norm) titleCache.set(uuid, norm) // don't cache misses — retry next scan
  return norm
}


/**
 Find the earliest callout opener in the raw block content. Handles both the DB-graph inline ref form `#[[uuid]]` and a literal `#name` (file graphs, or a tag Logseq has not yet converted). The literal form is resolved purely in transform.ts; the ref form needs an async title lookup, so it lives here.
 */
async function findOpener(raw: string): Promise<Opener | null> {
  const candidates: Opener[] = findLiteralOpeners(raw)

  REF_RE.lastIndex = 0
  for (const m of raw.matchAll(REF_RE)) {
    const title = await resolveRefTitle(m[1])
    const c = title ? classifyTag(title) : null
    if (c) {
      candidates.push({ index: m.index ?? 0, token: m[0], tag: c.tag, keyword: c.keyword, nonNative: c.nonNative, label: c.label })
    }
  }

  return earliest(candidates)
}

/** tag id/uuid -> title, cached (tags resolve to numeric ids like {id:167}). */
const tagTitleCache = new Map<string, string | null>()

async function resolveTagName(item: unknown): Promise<string | null> {
  if (!item || typeof item !== 'object') return null
  const it = item as { originalName?: string; name?: string; title?: string; id?: number | string; uuid?: string }
  const direct = it.originalName ?? it.name ?? it.title
  if (direct) return direct

  const ident: number | string | undefined = typeof it.uuid === 'string' ? it.uuid : it.id
  if (ident == null) return null
  const key = String(ident)
  if (tagTitleCache.has(key)) return tagTitleCache.get(key) ?? null

  let name: string | null = null
  try {
    const e = await logseq.Editor.getBlock(ident as never)
    name = (e?.title as string | undefined) ?? null
  } catch { /* ignore */ }
  tagTitleCache.set(key, name)
  return name
}

/**
 * Resolve a callout from a block's structured tags. DB graphs hoist a class-ref
 * tag (`#Tip` → `#[[uuid]]`) out of the title text, so plain-text detection
 * misses it — but the tag still lives in block.tags (as `{id}` / `{uuid}`).
 */
async function calloutFromBlockTags(block: unknown): Promise<TagClass | null> {
  const tags = (block as { tags?: unknown }).tags
  if (!Array.isArray(tags)) return null
  for (const item of tags) {
    const name = await resolveTagName(item)
    if (DEBUG && name) dbg('    tag', JSON.stringify(item), '=>', JSON.stringify(name))
    // Newer Logseq DB puts only the meta "Tag" class here; skip it.
    if (name && name.toLowerCase() === 'tag') continue
    const c = name ? classifyTag(name) : null
    if (c) return c
  }
  return null
}

/**
 * Newer Logseq DB doesn't put the applied class in block.tags — it lands in
 * block.refs as `{id: <n>}`. Resolve each ref and pick the first one that
 * classifies as a callout.
 */
async function calloutFromBlockRefs(block: unknown): Promise<TagClass | null> {
  const refs = (block as { refs?: unknown }).refs
  if (!Array.isArray(refs)) return null
  for (const item of refs) {
    const name = await resolveTagName(item)
    if (DEBUG && name) dbg('    ref', JSON.stringify(item), '=>', JSON.stringify(name))
    if (name && name.toLowerCase() === 'tag') continue
    const c = name ? classifyTag(name) : null
    if (c) return c
  }
  return null
}

async function processBlock(uuid: string): Promise<void> {
  const block = await logseq.Editor.getBlock(uuid)
  if (!block) return

  const raw = (block.title as string | undefined) ?? block.content ?? ''

  // DEBUG: dump any block that carries tags/refs or tag-ish text, so we can see
  // exactly what the SDK returns (the on-disk `#[[uuid]]` may be stripped from
  // .title for class-ref tags, which is why text detection misses them).
  const meta = block as { refs?: unknown[]; tags?: unknown[]; content?: string }
  const looksTagged =
    /#|\*\*|#\+BEGIN_/.test(raw) || (meta.refs?.length ?? 0) > 0 || (meta.tags?.length ?? 0) > 0
  if (DEBUG && looksTagged) {
    dbg('block', uuid,
      '\n    title=', JSON.stringify(raw.slice(0, 160)),
      '\n    content=', JSON.stringify((meta.content ?? '').slice(0, 160)),
      '\n    tags=', JSON.stringify(meta.tags),
      '\n    refs=', JSON.stringify(meta.refs))
  }

  if (!raw) return

  // non-native host carries a `**Label**` marker, so re-detect it here to (re)register the per-block overlay — this is what makes overlays survive reloads.
  if (raw.includes('#+BEGIN_')) {
    const tag = detectLabelTag(raw)
    if (DEBUG && looksTagged) dbg('  already wrapped; detectLabelTag =>', tag)
    if (tag) decorated.set(uuid, tag)
    return
  }

  const opener = await findOpener(raw)
  if (DEBUG && looksTagged) dbg('  findOpener =>', opener)

  if (opener) {
    const wrapped = buildWrapped(raw, opener)
    if (wrapped !== raw) {
      dbg('rewriting', uuid, '=>', JSON.stringify(wrapped))
      await logseq.Editor.updateBlock(uuid, wrapped)
    }
    if (opener.nonNative) decorated.set(uuid, opener.tag)
    return
  }

  // Fallback: the tag was hoisted out of the title text (a class-ref like
  // `#[[uuid]]`). Detect it from the block's structured tags and wrap the whole
  // block, stripping any leftover leading ref token first.
  const fromTags =
    (await calloutFromBlockTags(block)) ?? (await calloutFromBlockRefs(block))
  if (DEBUG && looksTagged) dbg('  calloutFromBlockTags/Refs =>', fromTags)
  if (!fromTags) return

  const tagName = fromTags.tag
  const cleaned = raw
    .replace(/^[ \t]*#?\[\[[^\]\n]+\]\][ \t]*\n?/, '') // leading #[[uuid]] / [[name]]
    .replace(/^[ \t]*#[A-Za-z][A-Za-z0-9_-]*[ \t]*\n?/, '') // or leading #name
    // Newer DB writes the bare tag name as the title (no `#`) — drop it.
    .replace(new RegExp(`^[ \\t]*${tagName}[ \\t]*\\n?`, 'i'), '')
  const synthetic: Opener = {
    index: 0,
    token: '',
    tag: fromTags.tag,
    keyword: fromTags.keyword,
    nonNative: fromTags.nonNative,
    label: fromTags.label,
  }
  const wrapped = buildWrapped(cleaned, synthetic)
  if (wrapped !== raw) {
    dbg('rewriting (tag-based)', uuid, '=>', JSON.stringify(wrapped))
    await logseq.Editor.updateBlock(uuid, wrapped)
  }
  if (fromTags.nonNative) decorated.set(uuid, fromTags.tag)
}

// === scanning ===

interface TreeBlock {
  uuid: string
  children?: unknown[]
}

type EditingState = string | boolean | null | undefined

async function walk(blocks: TreeBlock[], editingUuid: EditingState): Promise<void> {
  for (const b of blocks) {
    // Skip the block currently being edited so we never yank the cursor.
    if (b.uuid && b.uuid !== editingUuid) await processBlock(b.uuid)
    if (Array.isArray(b.children) && b.children.length > 0) {
      await walk(b.children as TreeBlock[], editingUuid)
    }
  }
}

async function scanCurrentPage(): Promise<void> {
  // Re-assert the base admonition stylesheet every scan. Logseq can drop
  // plugin-provided styles when switching graphs, and main() only injects this
  // once at load — so without this, native admonitions go unstyled in whichever
  // graph wasn't active when the plugin loaded. Keyed, so this is idempotent.
  logseq.provideStyle({ key: 'db-admonitions', style: ADMONITION_CSS })

  try {
    const editingUuid = (await logseq.Editor.checkEditing()) as EditingState
    const page =
      (await logseq.Editor.getCurrentPage()) ?? (await logseq.Editor.getTodayPage())
    const p = page as { originalName?: string; name?: string } | null
    dbg('scan: page =', p?.originalName ?? p?.name ?? '(none)')
    if (!page) return

    const blocks = await logseq.Editor.getPageBlocksTree(
      (page.name as string) ?? (page.uuid as string),
    )
    dbg('scan: top-level blocks =', blocks?.length ?? 0)
    if (!blocks) return

    decorated.clear()
    await walk(blocks as TreeBlock[], editingUuid)
    dbg('scan: decorated (non-native) =', decorated.size)
    recomputeCollapsed()
    // Regenerate per-block overlays for non-native tags found this scan. An
    // empty payload also clears stale overlays from the previous page.
    logseq.provideStyle({ key: 'admonition-overlays', style: generateOverlayCSS(decorated) })
  } catch (err) {
    console.warn('[admonition] scan error:', err)
  }
}

/**
 * Process blocks straight from a DB change event. Needed for the Journals feed
 * (and any multi-page view) where getCurrentPage() is null, so the page-scoped
 * scan finds nothing — here we act on exactly the blocks that changed.
 */
async function processChangedBlocks(blocks: Array<{ uuid?: string }>): Promise<void> {
  try {
    const editing = (await logseq.Editor.checkEditing()) as EditingState
    for (const b of blocks) {
      if (b?.uuid && b.uuid !== editing) await processBlock(b.uuid)
    }
    recomputeCollapsed()
    logseq.provideStyle({ key: 'admonition-overlays', style: generateOverlayCSS(decorated) })
  } catch (err) {
    console.warn('[admonition] onChanged error:', err)
  }
}

let scanTimer: ReturnType<typeof setTimeout> | undefined
function debouncedScan(delay = 400): void {
  clearTimeout(scanTimer)
  scanTimer = setTimeout(scanCurrentPage, delay)
}

// === orphan tag-page cleanup (manual command) ===

/**
 * Delete orphaned tag/class pages our callout names left behind. DB graphs
 * create a `#Note` class page the moment you type the tag; after we rewrite the
 * tag into `#+BEGIN_…` the page lingers with zero references. This sweeps ONLY
 * our callout-named pages, and only when truly orphaned (no references and no
 * content of their own). Any other tag/page is never touched. Reports results.
 */
async function removeOrphanTagPages(): Promise<void> {
  const names = [...Object.keys(CALLOUTS), ...Object.keys(NON_NATIVE)]
  const removed: string[] = []
  const kept: string[] = []

  for (const name of names) {
    try {
      const page = await logseq.Editor.getPage(name)
      if (!page) continue
      const title =
        (page as { originalName?: string; name?: string }).originalName ??
        (page as { name?: string }).name ??
        name

      // Guard 1: must have zero linked references. Fail-safe — on any doubt, keep.
      let referenced = true
      try {
        const refs = await logseq.Editor.getPageLinkedReferences(title)
        referenced = Array.isArray(refs) ? refs.length > 0 : !!refs
      } catch {
        referenced = true
      }
      if (referenced) {
        kept.push(title)
        continue
      }

      // Guard 2: must have no content of its own (auto-created tag pages are empty).
      const tree = await logseq.Editor.getPageBlocksTree(title)
      const hasContent =
        Array.isArray(tree) &&
        tree.some((b) => {
          const t = (
            (b as { title?: string; content?: string }).title ??
            (b as { content?: string }).content ??
            ''
          ).trim()
          return t.length > 0
        })
      if (hasContent) {
        kept.push(title)
        continue
      }

      await logseq.Editor.deletePage(title)
      removed.push(title)
    } catch (err) {
      console.warn('[admonition] cleanup error for', name, err)
    }
  }

  const msg = removed.length
    ? `Removed ${removed.length} orphan admonition tag page(s): ${removed.join(', ')}`
    : 'No orphan admonition tag pages to remove.'
  try {
    logseq.UI.showMsg(msg, removed.length ? 'success' : 'warning')
  } catch {
    /* ignore */
  }
  dbg('cleanup:', msg, '| kept:', kept)
}

// === entry ===

async function main(): Promise<void> {
  dbg('plugin loaded')

  // Half 2 of the merge: theme the native admonition blocks we create.
  logseq.provideStyle({ key: 'db-admonitions', style: ADMONITION_CSS })

  // Click-to-reveal for collapsed admonitions (e.g. #hint).
  installRevealHandler()

  setTimeout(scanCurrentPage, 800)

  logseq.App.onRouteChanged(() => debouncedScan(500))
  logseq.DB.onChanged((e) => {
    if (e.blocks && e.blocks.length > 0) {
      // Act on the changed blocks directly (covers the Journals feed where
      // getCurrentPage() is null), then also rescan the page for overlays.
      void processChangedBlocks(e.blocks as Array<{ uuid?: string }>)
      debouncedScan(400)
    }
  })

  // Slash command for each callout type (native + non-native): drop the opener
  // tag at the cursor.
  const allTags = [...Object.keys(CALLOUTS), ...Object.keys(NON_NATIVE)]
  for (const name of allTags) {
    logseq.Editor.registerSlashCommand(`Admonition: ${name}`, async () => {
      await logseq.Editor.insertAtEditingCursor(`#${name}\n`)
    })
  }

  // Command palette: manually sweep orphaned admonition tag pages.
  logseq.App.registerCommandPalette(
    { key: 'admonitions-remove-orphan-tags', label: 'Admonitions: remove orphan tag pages' },
    () => {
      void removeOrphanTagPages()
    },
  )

  logseq.beforeunload(async () => {
    clearTimeout(scanTimer)
  })
}

logseq.ready(main).catch(console.error)
