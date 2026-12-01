import { html, nothing } from 'lit'
import { state } from 'lit/decorators.js'
import { DialogComponent } from 'solid-ui'
import type { LiveStore } from 'rdflib'
import { validateQuestionnaireReferences, type QuestionnaireReference } from '../../../service/questionnaireReferences'
import styles from './QuestionnaireReferenceDialog.styles.css'
import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/button'
import '~icons/lucide/x'

export default class QuestionnaireReferenceDialog extends DialogComponent<void> {
  static styles = styles
  store!: LiveStore
  references: QuestionnaireReference[] = []

  @state()
  private accessor selected: QuestionnaireReference | null = null

  @state()
  private accessor objectUrl = ''

  @state()
  private accessor mediaType = ''

  @state()
  private accessor loading = false

  @state()
  private accessor error = ''

  private requestId = 0

  disconnectedCallback () {
    ++this.requestId
    this.clearObjectUrl()
    super.disconnectedCallback()
  }

  private clearObjectUrl () {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl)
    this.objectUrl = ''
  }

  private async openReference (reference: QuestionnaireReference) {
    const requestId = ++this.requestId
    this.clearObjectUrl()
    this.error = ''
    this.loading = true
    this.selected = null
    try {
      validateQuestionnaireReferences([reference])
      this.selected = reference
      const response = await this.store.fetcher._fetch(reference.url, { method: 'GET', credentials: 'include' })
      if (!response.ok) throw new Error(`Unable to load ${reference.name} (HTTP ${response.status}).`)
      const blob = await response.blob()
      if (requestId !== this.requestId) return
      this.mediaType = (blob.type || reference.mediaType).split(';')[0].trim().toLowerCase()
      this.objectUrl = URL.createObjectURL(blob)
    } catch (error) {
      if (requestId !== this.requestId) return
      this.error = error instanceof Error ? error.message : 'Unable to open this reference.'
    } finally {
      if (requestId === this.requestId) this.loading = false
    }
  }

  protected render () {
    return html`
      <solid-ui-dialog>
        <solid-ui-dialog-header slot="header">
          <h1>Reference materials</h1>
          <solid-ui-button variant="ghost" aria-label="Close references" @click=${() => this.close()}>
            <icon-lucide-x slot="icon"></icon-lucide-x>
          </solid-ui-button>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          <p>Open a reference without losing your place in the quiz.</p>
          <nav aria-label="Reference materials">
            ${this.references.map(reference => html`
              <solid-ui-button variant=${reference.url === this.selected?.url ? 'primary' : 'secondary'}
                @click=${() => { void this.openReference(reference) }}>${reference.name}</solid-ui-button>
            `)}
          </nav>
          ${this.loading ? html`<p role="status">Loading reference…</p>` : nothing}
          ${this.error ? html`<p class="error" role="alert">${this.error} Check access permissions or open the original link.</p>` : nothing}
          ${this.selected ? html`
            <h2>${this.selected.name}</h2>
            ${this.objectUrl
              ? this.mediaType.startsWith('image/')
                ? html`<img src=${this.objectUrl} alt=${this.selected.name}
                    @error=${() => { this.error = 'This image could not be displayed.' }}>`
                : this.mediaType === 'application/pdf'
                  ? html`<iframe src=${this.objectUrl} title=${this.selected.name}></iframe>`
                  : html`<p>Download this document to view it in your preferred application.</p>`
              : nothing}
            <div class="links">
              ${this.objectUrl ? html`<a href=${this.objectUrl} download=${this.selected.name}>Download ${this.selected.name}</a>` : nothing}
              <a href=${this.selected.url} target="_blank" rel="noopener noreferrer">Open original link</a>
            </div>
          ` : nothing}
        </solid-ui-dialog-content>
      </solid-ui-dialog>
    `
  }
}

customElements.define('questionnaire-reference-dialog', QuestionnaireReferenceDialog)
