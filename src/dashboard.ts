import { DEFAULT_ADMONITIONS, type AdmonitionEntry } from './settings'

export function toggleDashboard() {
  const existing = document.getElementById('admonition-dashboard')
  if (existing) {
    closeDashboard()
    return
  }

  logseq.showMainUI()

  const overlay = document.createElement('div')
  overlay.id = 'admonition-dashboard'
  overlay.style.cssText = `
    position: fixed; inset: 0; background: rgba(0,0,0,0.5);
    display: flex; align-items: center; justify-content: center;
    z-index: 999999;
  `
  
  const modal = document.createElement('div')
  modal.style.cssText = `
    background: var(--ls-primary-background-color, #fff);
    color: var(--ls-primary-text-color, #333);
    width: 800px; max-width: 90vw; height: 80vh; max-height: 800px;
    border-radius: 8px; display: flex; flex-direction: column;
    box-shadow: 0 10px 30px rgba(0,0,0,0.2); overflow: hidden;
    border: 1px solid var(--ls-border-color, #ccc);
  `

  const header = document.createElement('div')
  header.style.cssText = 'padding: 16px; border-bottom: 1px solid var(--ls-border-color, #ccc); display: flex; justify-content: space-between; align-items: center;'
  header.innerHTML = `<div>
    <h2 style="margin: 0; font-size: 1.2rem;">Admonitions Configuration</h2>
    <a id="dash-glyph-link" href="https://tabler.io/icons" style="font-size: 0.8rem; opacity: 0.7; cursor: pointer; color: inherit;">Browse glyph codepoints (Tabler Icons) ↗</a>
  </div>
  <div>
    <button id="dash-add-btn" style="padding: 6px 12px; margin-right: 8px; cursor: pointer; border-radius: 4px; border: 1px solid #0891b2; background: #0891b2; color: #fff;">Add New</button>
    <button id="dash-close-btn" style="padding: 6px 12px; cursor: pointer; border-radius: 4px; border: 1px solid var(--ls-border-color, #ccc); background: transparent; color: inherit;">Close</button>
  </div>`

  const content = document.createElement('div')
  content.style.cssText = 'flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px;'

  const currentSettings = (logseq.settings?.admonitions as Record<string, AdmonitionEntry>) || DEFAULT_ADMONITIONS

  // State
  let configMap = new Map<string, AdmonitionEntry>()
  for (const [k, v] of Object.entries(currentSettings)) {
    configMap.set(k, { ...v })
  }

  function renderList() {
    content.innerHTML = ''
    for (const [id, entry] of configMap.entries()) {
      const row = document.createElement('div')
      row.style.cssText = 'display: flex; gap: 12px; align-items: center; padding: 12px; border: 1px solid var(--ls-border-color, #eee); border-radius: 6px;'
      
      const isNative = entry.native

      row.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 4px; width: 120px;">
          <label style="font-size: 0.8rem; opacity: 0.8;">ID / Tag</label>
          <input type="text" class="inp-tag" value="${entry.tag}" ${isNative ? 'disabled title="Built-in"' : ''} style="padding: 4px; border-radius: 4px; border: 1px solid var(--ls-border-color, #ccc); background: var(--ls-secondary-background-color, #f5f5f5); color: inherit;" />
        </div>
        <div style="display: flex; flex-direction: column; gap: 4px; width: 120px;">
          <label style="font-size: 0.8rem; opacity: 0.8;">Label</label>
          <input type="text" class="inp-label" value="${entry.label}" style="padding: 4px; border-radius: 4px; border: 1px solid var(--ls-border-color, #ccc); background: var(--ls-secondary-background-color, #f5f5f5); color: inherit;" />
        </div>
        <div style="display: flex; flex-direction: column; gap: 4px; width: 60px;">
          <label style="font-size: 0.8rem; opacity: 0.8;">Color</label>
          <input type="color" class="inp-color" value="${entry.color || '#6b7280'}" style="padding: 0; width: 32px; height: 32px; border: none; cursor: pointer; background: transparent;" />
        </div>
        <div style="display: flex; flex-direction: column; gap: 4px; width: 100px;">
          <label style="font-size: 0.8rem; opacity: 0.8;" title="Tabler icon codepoint">Glyph</label>
          <input type="text" class="inp-glyph" value="${entry.glyph || ''}" placeholder="e.g. f89c" style="padding: 4px; border-radius: 4px; border: 1px solid var(--ls-border-color, #ccc); background: var(--ls-secondary-background-color, #f5f5f5); color: inherit;" />
        </div>
        <div style="display: flex; align-items: center; gap: 4px; width: 120px; padding-top: 18px;">
          <input type="checkbox" class="inp-collapse" ${entry.collapsed ? 'checked' : ''} style="cursor: pointer;" />
          <label style="font-size: 0.85rem; cursor: pointer;">Click to reveal</label>
        </div>
        <div style="display: flex; align-items: center; justify-content: flex-end; flex: 1; padding-top: 18px;">
          <button class="btn-del" ${isNative ? 'disabled style="opacity: 0.3; cursor: not-allowed;"' : 'style="cursor: pointer; padding: 4px 8px; color: #e11d48; border: 1px solid #e11d48; border-radius: 4px; background: transparent;"'}>Delete</button>
        </div>
      `
      
      if (!isNative) {
        row.querySelector('.inp-tag')!.addEventListener('change', (e) => {
          entry.tag = (e.target as HTMLInputElement).value
          save()
        })
      }
      row.querySelector('.inp-label')!.addEventListener('change', (e) => {
        entry.label = (e.target as HTMLInputElement).value
        save()
      })
      row.querySelector('.inp-color')!.addEventListener('change', (e) => {
        entry.color = (e.target as HTMLInputElement).value
        save()
      })
      row.querySelector('.inp-glyph')!.addEventListener('change', (e) => {
        entry.glyph = (e.target as HTMLInputElement).value
        save()
      })
      row.querySelector('.inp-collapse')!.addEventListener('change', (e) => {
        entry.collapsed = (e.target as HTMLInputElement).checked
        save()
      })
      if (!isNative) {
        row.querySelector('.btn-del')!.addEventListener('click', () => {
          configMap.delete(id)
          renderList()
          save()
        })
      }
      
      content.appendChild(row)
    }
  }

  function save() {
    const newSettings: Record<string, AdmonitionEntry> = {}
    for (const [k, v] of configMap.entries()) {
      newSettings[k] = v
    }
    logseq.updateSettings({ admonitions: newSettings })
  }

  renderList()

  modal.appendChild(header)
  modal.appendChild(content)
  overlay.appendChild(modal)
  document.body.appendChild(overlay)

  document.getElementById('dash-glyph-link')!.addEventListener('click', (e) => {
    e.preventDefault()
    logseq.App.openExternalLink('https://tabler.io/icons')
  })
  document.getElementById('dash-close-btn')!.addEventListener('click', closeDashboard)
  document.getElementById('dash-add-btn')!.addEventListener('click', () => {
    const newId = 'custom_' + Date.now()
    configMap.set(newId, {
      tag: 'new_admonition',
      label: 'New Admonition',
      color: '#0891b2',
      host: 'NOTE'
    })
    renderList()
    save()
    content.scrollTop = content.scrollHeight
  })

  // close on click outside
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeDashboard()
  })
}

export function closeDashboard() {
  const el = document.getElementById('admonition-dashboard')
  if (el) el.remove()
  logseq.hideMainUI()
}
