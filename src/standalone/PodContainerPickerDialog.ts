import { css, html, nothing } from 'lit'
import { keyed } from 'lit/directives/keyed.js'
import { DialogComponent } from 'solid-ui'
import { Namespace, sym } from 'rdflib'
import type { LiveStore, NamedNode } from 'rdflib'
import { createContainerIfMissing } from '../service/types'

import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/button'
import 'solid-ui/components/error-state'
import '~icons/lucide/folder'
import '~icons/lucide/x'
import { userFacingError } from '../utils/errorHandling'

const ldp = Namespace('http://www.w3.org/ns/ldp#')

export type CreationFormat = 'quiz' | 'survey' | 'learning-module' | 'writing-practice' | 'study-module'

type PodContainer = {
  url: string
  label: string
}

export default class PodContainerPickerDialog extends DialogComponent<void> {
  static styles = css`
    solid-ui-dialog-content {
      display: block;
      width: min(680px, calc(100vw - 32px));
      max-height: min(650px, calc(100vh - 100px));
      overflow: auto;
      font-size: 16px;
    }
    solid-ui-dialog-content *, solid-ui-dialog-header h1 { font-size: 16px; }
    .location { color: var(--solid-ui-color-gray-500, #667085); overflow-wrap: anywhere; }
    .status { color: var(--solid-ui-color-gray-500, #667085); }
    .error { color: var(--solid-ui-color-danger, #b42318); }
    ul { display: grid; gap: 8px; max-height: 330px; overflow-y: auto; padding: 0; list-style: none; }
    .actions, .name-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .name-actions { align-items: end; margin-top: 16px; }
    label { display: grid; flex: 1 1 260px; gap: 6px; color: var(--solid-ui-color-gray-700, #344054); font-weight: 600; }
    input { box-sizing: border-box; width: 100%; padding: 9px 10px; border: 1px solid var(--solid-ui-color-gray-300, #c8cedb); border-radius: 8px; color: var(--solid-ui-color-gray-700, #344054); font: inherit; }
    solid-ui-button.folder { display: flex; width: 100%; justify-content: flex-start; }
    .folder icon-lucide-folder { width: 16px; height: 16px; color: var(--solid-ui-color-gray-500, #667085); }
    solid-ui-button.close { display: inline-flex; width: 40px; height: 40px; }
  `

  store!: LiveStore
  storageUrl = ''
  format: CreationFormat = 'quiz'
  onCreate: ((baseUrl: string, name: string, format: CreationFormat) => Promise<void>) | undefined
  onSelectLocation: ((baseUrl: string, name: string) => Promise<void>) | undefined
  onClose: (() => void) | undefined

  private currentUrl = ''
  private folders: PodContainer[] = []
  private loading = false
  private error = ''
  private nameMode: 'folder' | 'questionnaire' = 'questionnaire'

  protected firstUpdated (): void {
    this.currentUrl = this.storageUrl.endsWith('/') ? this.storageUrl : `${this.storageUrl}/`
    void this.loadCurrentFolder()
  }

  private async loadCurrentFolder (): Promise<void> {
    this.loading = true
    this.error = ''
    this.requestUpdate()
    try {
      if (!this.store.fetcher) throw new Error('Unable to browse your Pod: no Solid fetcher is available.')
      const container = sym(this.currentUrl)
      await this.store.fetcher.load(container.doc(), { force: true, clearPreviousData: true })
      this.folders = (this.store.each(container, ldp('contains')) as NamedNode[])
        .filter(term => term.termType === 'NamedNode' && term.uri.endsWith('/'))
        .map(term => ({
          url: term.uri,
          label: decodeURIComponent(new URL(term.uri).pathname.split('/').filter(Boolean).pop() ?? term.uri)
        }))
        .sort((left, right) => left.label.localeCompare(right.label))
    } catch (caught) {
      this.error = userFacingError(caught, 'Unable to browse this Pod folder.', 'Unable to browse this Pod folder.')
    } finally {
      this.loading = false
      this.requestUpdate()
    }
  }

  private finish (): void {
    this.close()
    this.onClose?.()
  }

  private async create (): Promise<void> {
    if (this.loading) return
    const input = this.renderRoot.querySelector<HTMLInputElement>('input')
    const name = input?.value.trim() ?? ''
    if (!name || name === '.' || name === '..') {
      this.error = `Enter a ${this.nameMode === 'folder' ? 'folder' : 'name'}.`
      this.requestUpdate()
      return
    }

    this.loading = true
    this.error = ''
    this.requestUpdate()
    try {
      if (this.nameMode === 'folder') {
        const folderUrl = `${this.currentUrl}${encodeURIComponent(name)}/`
        await createContainerIfMissing(this.store, folderUrl)
        this.currentUrl = folderUrl
        this.nameMode = 'questionnaire'
        await this.loadCurrentFolder()
      } else {
        if (this.format === 'study-module') {
          const onSelectLocation = this.onSelectLocation
          if (!onSelectLocation) throw new Error('Location selection is not configured.')
          await onSelectLocation(this.currentUrl, name)
          this.finish()
          return
        }
        const onCreate = this.onCreate
        if (!onCreate) throw new Error('Creation is not configured.')
        await onCreate(this.currentUrl, name, this.format)
        this.finish()
      }
    } catch (caught) {
      this.error = userFacingError(caught, 'Unable to create this item.', 'Unable to create this item.')
      this.loading = false
      this.requestUpdate()
    }
  }

  protected render () {
    return html`
      <solid-ui-dialog>
        <solid-ui-dialog-header slot="header">
          <h1>Create</h1>
          <solid-ui-button class="close" variant="ghost" aria-label="Close" @click=${() => this.finish()}>
            <icon-lucide-x slot="icon"></icon-lucide-x>
          </solid-ui-button>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          <p class="location">Current folder: ${this.currentUrl}</p>
          ${this.error ? html`
            <solid-ui-error-state title="Unable to create this item" message=${this.error}></solid-ui-error-state>
          ` : nothing}
          <div class="actions">
            <solid-ui-button variant="secondary"
              ?disabled=${this.loading || this.currentUrl === `${this.storageUrl.endsWith('/') ? this.storageUrl : `${this.storageUrl}/`}`}
              @click=${() => {
                const parent = this.currentUrl.replace(/[^/]+\/$/, '')
                if (parent) {
                  this.currentUrl = parent
                  void this.loadCurrentFolder()
                }
              }}>Parent</solid-ui-button>
            ${this.nameMode === 'questionnaire' ? html`
              <solid-ui-button variant="secondary" ?disabled=${this.loading}
                @click=${() => { this.nameMode = 'folder'; this.error = ''; this.requestUpdate() }}>
                Create folder
              </solid-ui-button>
            ` : nothing}
          </div>
          ${this.format === 'study-module' ? html`
            <div class="name-actions">
              <label>Module name
                <input autofocus @keydown=${(event: KeyboardEvent) => {
                  if (event.key === 'Enter') void this.create()
                }}>
              </label>
              <solid-ui-button variant="primary" ?disabled=${this.loading} @click=${() => { void this.create() }}>
                Continue
              </solid-ui-button>
            </div>
          ` : html`
            <div class="name-actions">
              <label>${this.nameMode === 'folder' ? 'Folder name' : 'Name'}
                ${keyed(this.nameMode, html`<input autofocus @keydown=${(event: KeyboardEvent) => {
                  if (event.key === 'Enter') void this.create()
                }}>`)}
              </label>
              <solid-ui-button variant="primary" ?disabled=${this.loading} @click=${() => { void this.create() }}>
                Create
              </solid-ui-button>
              ${this.nameMode === 'folder' ? html`
                <solid-ui-button variant="secondary" ?disabled=${this.loading}
                  @click=${() => { this.nameMode = 'questionnaire'; this.error = ''; this.requestUpdate() }}>
                  Cancel
                </solid-ui-button>
              ` : nothing}
            </div>
          `}
          ${this.loading ? html`<p class="status">Loading…</p>` : html`
            <ul>
              ${this.folders.map(child => html`
                <li><solid-ui-button class="folder" variant="secondary" @click=${() => {
                  this.currentUrl = child.url
                  void this.loadCurrentFolder()
                }}><icon-lucide-folder slot="icon" aria-hidden="true"></icon-lucide-folder>${child.label}</solid-ui-button></li>
              `)}
            </ul>
            ${!this.folders.length && !this.error ? html`<p class="status">No folders found here. You can create this item in the current folder.</p>` : nothing}
          `}
        </solid-ui-dialog-content>
      </solid-ui-dialog>
    `
  }
}

customElements.define('questionaire-container-picker-dialog', PodContainerPickerDialog)
