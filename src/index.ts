import '@logseq/libs'
import { classifyTag, type TagClass } from './callouts'
import { generateAdmonitionCSS } from './styles'
import {
  buildWrapped,
  earliest,
  findLiteralOpeners,
  REF_RE,
  type Opener,
} from './transform'
import { detectLabelTag, generateOverlayCSS } from './overlays'
import {
  SETTINGS_SCHEMA,
  buildRuntimeConfig,
  type RuntimeConfig,
} from './settings'

/**
 * logseq-admonitions
 *
 * Watches blocks for a callout tag and rewrites it, in place, into a native
 * Logseq admonition. The native block is then themed by the injected CSS.
 * All admonition definitions (types, colors, glyphs, fonts) are driven by
 * user-editable settings — see settings.ts.
 */

const DEBUG = true
function dbg(...args: unknown[]): void {
  if (DEBUG) console.log('[admonition]', ...args)
}

// ── runtime config (rebuilt on settings change) ──

let config: RuntimeConfig = buildRuntimeConfig()
const classify = (name: string): TagClass | null => classifyTag(name, config)

// ── tag-ref resolution ──

const titleCache = new Map<string, string | null>()
const decorated = new Map<string, string>()
const collapsedUuids = new Set<string>()

function recomputeCollapsed(): void {
  collapsedUuids.clear()
  for (const [uuid, tag] of decorated) {
    const info = config.nonNativeTypes.get(tag)
    if (info?.entry.collapsed) collapsedUuids.add(uuid)
  }
}

/**
 * Toggle-on-click for collapsed admonitions. Intercepts mousedown in the
 * capture phase to prevent Logseq's edit mode and toggle reveal instead.
 */
function installRevealHandler(): void {
  const docs: Document[] = []
  try {
    const appDoc = (top as (Window & typeof globalThis) | null)?.document ?? parent.document
    if (appDoc) docs.push(appDoc)
  } catch { /* cross-origin */ }
  if (!docs.includes(document)) docs.push(document)

  const onDown = (e: Event) => {
    const t = e.target as HTMLElement | null
    if (!t || typeof t.closest !== 'function') return
    const lsBlock = t.closest('.ls-block[blockid]') as HTMLElement | null
    if (!lsBlock) return
    const uuid = lsBlock.getAttribute('blockid')
    if (!uuid || !collapsedUuids.has(uuid)) return
    const adm = lsBlock.querySelector('.admonitionblock') as HTMLElement | null
    if (!adm || adm.closest('.ls-block[blockid]') !== lsBlock) return
    const onIcon = !!t.closest('.admonition-icon')
    const revealed = adm.classList.contains('admonition-revealed')
    if (revealed && !onIcon) return
    e.preventDefault()
    e.stopPropagation()
    adm.classList.toggle('admonition-revealed')
  }

  for (const d of docs) {
    d.addEventListener('mousedown', onDown, true)
    d.addEventListener('pointerdown', onDown, true)
  }
  dbg('installRevealHandler: armed on', docs.length, 'document(s)')
}

async function resolveRefTitle(uuid: string): Promise<string | null> {
  const cached = titleCache.get(uuid)
  if (cached) return cached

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
  if (norm) titleCache.set(uuid, norm)
  return norm
}

async function findOpener(raw: string): Promise<Opener | null> {
  const candidates: Opener[] = findLiteralOpeners(raw, classify)

  REF_RE.lastIndex = 0
  for (const m of raw.matchAll(REF_RE)) {
    const title = await resolveRefTitle(m[1])
    const c = title ? classifyTag(title, config) : null
    if (c) {
      candidates.push({ index: m.index ?? 0, token: m[0], tag: c.tag, keyword: c.keyword, nonNative: c.nonNative, label: c.label })
    }
  }

  return earliest(candidates)
}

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

async function calloutFromBlockTags(block: unknown): Promise<TagClass | null> {
  const tags = (block as { tags?: unknown }).tags
  if (!Array.isArray(tags)) return null
  for (const item of tags) {
    const name = await resolveTagName(item)
    if (DEBUG && name) dbg('    tag', JSON.stringify(item), '=>', JSON.stringify(name))
    if (name && name.toLowerCase() === 'tag') continue
    const c = name ? classifyTag(name, config) : null
    if (c) return c
  }
  return null
}

async function calloutFromBlockRefs(block: unknown): Promise<TagClass | null> {
  const refs = (block as { refs?: unknown }).refs
  if (!Array.isArray(refs)) return null
  for (const item of refs) {
    const name = await resolveTagName(item)
    if (DEBUG && name) dbg('    ref', JSON.stringify(item), '=>', JSON.stringify(name))
    if (name && name.toLowerCase() === 'tag') continue
    const c = name ? classifyTag(name, config) : null
    if (c) return c
  }
  return null
}

async function processBlock(uuid: string): Promise<void> {
  const block = await logseq.Editor.getBlock(uuid)
  if (!block) return

  const raw = (block.title as string | undefined) ?? block.content ?? ''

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

  if (raw.includes('#+BEGIN_')) {
    const tag = detectLabelTag(raw, config)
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

  const fromTags =
    (await calloutFromBlockTags(block)) ?? (await calloutFromBlockRefs(block))
  if (DEBUG && looksTagged) dbg('  calloutFromBlockTags/Refs =>', fromTags)
  if (!fromTags) return

  const tagName = fromTags.tag
  const cleaned = raw
    .replace(/^[ \t]*#?\[\[[^\]\n]+\]\][ \t]*\n?/, '')
    .replace(/^[ \t]*#[A-Za-z][A-Za-z0-9_-]*[ \t]*\n?/, '')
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

// ── scanning ──

interface TreeBlock {
  uuid: string
  children?: unknown[]
}

type EditingState = string | boolean | null | undefined

async function walk(blocks: TreeBlock[], editingUuid: EditingState): Promise<void> {
  for (const b of blocks) {
    if (b.uuid && b.uuid !== editingUuid) await processBlock(b.uuid)
    if (Array.isArray(b.children) && b.children.length > 0) {
      await walk(b.children as TreeBlock[], editingUuid)
    }
  }
}

function injectStyles(): void {
  logseq.provideStyle({ key: 'db-admonitions', style: generateAdmonitionCSS(config) })
}

async function scanCurrentPage(): Promise<void> {
  injectStyles()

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
    logseq.provideStyle({ key: 'admonition-overlays', style: generateOverlayCSS(decorated, config) })
  } catch (err) {
    console.warn('[admonition] scan error:', err)
  }
}

async function processChangedBlocks(blocks: Array<{ uuid?: string }>): Promise<void> {
  try {
    const editing = (await logseq.Editor.checkEditing()) as EditingState
    for (const b of blocks) {
      if (b?.uuid && b.uuid !== editing) await processBlock(b.uuid)
    }
    recomputeCollapsed()
    logseq.provideStyle({ key: 'admonition-overlays', style: generateOverlayCSS(decorated, config) })
  } catch (err) {
    console.warn('[admonition] onChanged error:', err)
  }
}

let scanTimer: ReturnType<typeof setTimeout> | undefined
function debouncedScan(delay = 400): void {
  clearTimeout(scanTimer)
  scanTimer = setTimeout(scanCurrentPage, delay)
}

// ── orphan tag-page cleanup ──

async function removeOrphanTagPages(): Promise<void> {
  const names = config.allIds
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

      let referenced = true
      try {
        const refs = await logseq.Editor.getPageLinkedReferences(title)
        referenced = Array.isArray(refs) ? refs.length > 0 : !!refs
      } catch {
        referenced = true
      }
      if (referenced) { kept.push(title); continue }

      const tree = await logseq.Editor.getPageBlocksTree(title)
      const hasContent =
        Array.isArray(tree) &&
        tree.some((b) => {
          const t = (
            (b as { title?: string; content?: string }).title ??
            (b as { content?: string }).content ?? ''
          ).trim()
          return t.length > 0
        })
      if (hasContent) { kept.push(title); continue }

      await logseq.Editor.deletePage(title)
      removed.push(title)
    } catch (err) {
      console.warn('[admonition] cleanup error for', name, err)
    }
  }

  const msg = removed.length
    ? `Removed ${removed.length} orphan admonition tag page(s): ${removed.join(', ')}`
    : 'No orphan admonition tag pages to remove.'
  try { logseq.UI.showMsg(msg, removed.length ? 'success' : 'warning') } catch { /* ignore */ }
  dbg('cleanup:', msg, '| kept:', kept)
}
import { toggleDashboard } from './dashboard'

// ── entry ──

async function main(): Promise<void> {
  dbg('plugin loaded')

  // Register settings schema and build initial config.
  logseq.useSettingsSchema(SETTINGS_SCHEMA as never)
  config = buildRuntimeConfig(logseq.settings as Record<string, unknown> | null)
  dbg('config: native =', config.nativeTypes.size, 'nonNative =', config.nonNativeTypes.size)

  injectStyles()
  installRevealHandler()

  setTimeout(scanCurrentPage, 800)

  logseq.App.onRouteChanged(() => debouncedScan(500))
  logseq.DB.onChanged((e) => {
    if (e.blocks && e.blocks.length > 0) {
      void processChangedBlocks(e.blocks as Array<{ uuid?: string }>)
      debouncedScan(400)
    }
  })

  // Rebuild on settings change.
  logseq.onSettingsChanged(() => {
    dbg('settings changed, rebuilding config')
    config = buildRuntimeConfig(logseq.settings as Record<string, unknown> | null)
    injectStyles()
    debouncedScan(200)
  })

  // Register dashboard toggle
  logseq.App.registerUIItem('toolbar', {
    key: 'admonitions-dashboard',
    template: `<a data-on-click="toggleDashboard" class="button" title="Admonitions Settings"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="M11.5 21h-5.5a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v6"/><path d="M9 18h2"/><path d="M15 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0"/><path d="M20.2 20.2l1.8 1.8"/></svg></a>`,
  })
  logseq.provideModel({ toggleDashboard })

  logseq.App.registerCommandPalette(
    { key: 'admonitions-open-dashboard', label: 'Admonitions: Open Settings Dashboard' },
    () => { toggleDashboard() }
  )

  // Slash commands for each registered tag.
  for (const tag of config.allTags) {
    logseq.Editor.registerSlashCommand(`Admonition: ${tag}`, async () => {
      await logseq.Editor.insertAtEditingCursor(`#${tag}\n`)
    })
  }

  logseq.App.registerCommandPalette(
    { key: 'admonitions-remove-orphan-tags', label: 'Admonitions: remove orphan tag pages' },
    () => { void removeOrphanTagPages() },
  )

  logseq.beforeunload(async () => {
    clearTimeout(scanTimer)
  })
}

logseq.ready(main).catch(console.error)
