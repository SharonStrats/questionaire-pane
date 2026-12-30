import { html, nothing } from 'lit'
import { state } from 'lit/decorators.js'
import { DialogComponent } from 'solid-ui'
import { sym, type LiveStore, type NamedNode } from 'rdflib'
import { createQuestionaireLogic } from '../../../service/questionaireLogic'
import { readQuestionValue } from '../../../service/questionAccessors'
import { questionairePredicates } from '../../../service/predicates'
import {
  MAX_QUESTIONNAIRE_REFERENCES,
  readQuestionnaireReferences,
  uploadQuestionnaireReference,
  validateQuestionnaireReferences,
  type QuestionnaireReference
} from '../../../service/questionnaireReferences'
import styles from './QuestionnaireInformationDialog.styles.css'
import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/button'
import '~icons/lucide/x'
import '~icons/lucide/paperclip'

interface ReferenceDraft {
  name: string
  reference?: QuestionnaireReference
  file?: File
}

export default class QuestionnaireInformationDialog extends DialogComponent<void> {
  static styles = styles
  store!: LiveStore
  subject!: NamedNode
  onSaved?: () => void

  @state()
  private accessor description = ''

  @state()
  private accessor keepQuestionsInOrder = false

  @state()
  private accessor references: ReferenceDraft[] = []

  @state()
  private accessor busy = true

  @state()
  private accessor ready = false

  @state()
  private accessor error = ''

  @state()
  private accessor linkName = ''

  @state()
  private accessor linkUrl = ''

  protected firstUpdated () {
    void this.loadInformation()
  }

  private async loadInformation () {
    this.busy = true
    this.error = ''
    try {
      const draft = sym(`${this.subject.doc().uri.replace(/index\.ttl$/, '')}draft.ttl`)
      await this.store.fetcher.load(draft.doc())
      this.description = readQuestionValue(this.store, draft, 'description')
      this.keepQuestionsInOrder = this.store.any(
        draft,
        questionairePredicates.questionnaire.keepQuestionsInOrder,
        undefined,
        draft.doc()
      )?.value === 'true'
      this.references = readQuestionnaireReferences(this.store, draft).map(reference => ({ name: reference.name, reference }))
      this.ready = true
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to load questionnaire information.'
    } finally {
      this.busy = false
    }
  }

  private addFiles (files: File[]) {
    if (this.busy || !this.ready) return
    this.error = ''
    if (this.references.length + files.length > MAX_QUESTIONNAIRE_REFERENCES) {
      this.error = 'Attach up to two reference materials. Remove one before adding another.'
      return
    }
    this.references = [...this.references, ...files.map(file => ({ name: file.name, file }))]
  }

  private addLink () {
    if (this.busy) return
    try {
      const reference = { url: this.linkUrl.trim(), name: this.linkName.trim(), mediaType: '' }
      validateQuestionnaireReferences([
        ...this.references.map(item => item.reference).filter((item): item is QuestionnaireReference => Boolean(item)),
        reference
      ])
      if (this.references.length >= MAX_QUESTIONNAIRE_REFERENCES) throw new Error('Attach up to two reference materials.')
      this.references = [...this.references, { name: reference.name, reference }]
      this.linkName = ''
      this.linkUrl = ''
      this.error = ''
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Enter a valid reference name and link.'
    }
  }

  private async save () {
    if (this.busy || !this.ready) return
    this.busy = true
    this.error = ''
    try {
      const references: QuestionnaireReference[] = []
      for (const item of this.references) {
        if (!item.reference && item.file) {
          item.reference = await uploadQuestionnaireReference(this.store, this.subject, item.file)
          item.name = item.reference.name
        }
        if (!item.reference) throw new Error('A reference is missing its file or link.')
        references.push(item.reference)
      }
      await createQuestionaireLogic(this.store).updateQuestionnaireDescription({
        baseUrl: this.subject.doc().uri.replace(/index\.ttl$/, ''),
        description: this.description,
        references,
        keepQuestionsInOrder: this.keepQuestionsInOrder
      })
      this.onSaved?.()
      this.close()
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to save questionnaire information.'
    } finally {
      this.busy = false
    }
  }

  protected render () {
    const full = this.references.length >= MAX_QUESTIONNAIRE_REFERENCES
    return html`
      <solid-ui-dialog>
        <solid-ui-dialog-header slot="header">
          <h1>Questionnaire information</h1>
          <solid-ui-button variant="ghost" aria-label="Close information" ?disabled=${this.busy} @click=${() => this.close()}>
            <icon-lucide-x slot="icon"></icon-lucide-x>
          </solid-ui-button>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          <label>Instructions
            <textarea aria-label="Questionnaire instructions" rows="5" .value=${this.description}
              ?disabled=${this.busy} @input=${(event: Event) => { this.description = (event.currentTarget as HTMLTextAreaElement).value }}></textarea>
          </label>
          <label class="checkbox">
            <input type="checkbox" .checked=${this.keepQuestionsInOrder} ?disabled=${this.busy}
              @change=${(event: Event) => { this.keepQuestionsInOrder = (event.currentTarget as HTMLInputElement).checked }}>
            Keep questions in order
          </label>
          <h2>Reference materials (${this.references.length}/2)</h2>
          <p>Attach up to two images or documents for participants to consult during the quiz. Save, then publish to include them in a new quiz version.</p>
          <ul>
            ${this.references.map((item, index) => html`
              <li><span>${item.name}</span>
                <solid-ui-button variant="ghost" aria-label=${`Remove ${item.name}`} ?disabled=${this.busy}
                  @click=${() => { this.references = this.references.filter((_, itemIndex) => itemIndex !== index) }}>Remove</solid-ui-button>
              </li>
            `)}
          </ul>
          <label class="upload" @dragover=${(event: DragEvent) => event.preventDefault()}
            @drop=${(event: DragEvent) => {
              event.preventDefault()
              const files = Array.from(event.dataTransfer?.files ?? [])
              if (files.length) this.addFiles(files)
              else this.error = 'Drop actual files here. Save an image from Messages first if it only supplies a link.'
            }}>
            <icon-lucide-paperclip aria-hidden="true"></icon-lucide-paperclip>
            Upload or drop reference files
            <input type="file" aria-label="Reference files" multiple accept="image/*,.heic,.heif,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt"
              ?disabled=${this.busy || full} @change=${(event: Event) => {
                const input = event.currentTarget as HTMLInputElement
                this.addFiles(Array.from(input.files ?? []))
                input.value = ''
              }}>
          </label>
          <div class="link-fields">
            <label>Reference name<input aria-label="Reference name" .value=${this.linkName} ?disabled=${this.busy || full}
              @input=${(event: Event) => { this.linkName = (event.currentTarget as HTMLInputElement).value }}></label>
            <label>Reference link<input type="url" aria-label="Reference link" .value=${this.linkUrl} ?disabled=${this.busy || full}
              placeholder="https://…" @input=${(event: Event) => { this.linkUrl = (event.currentTarget as HTMLInputElement).value }}></label>
            <solid-ui-button variant="secondary" ?disabled=${this.busy || full} @click=${() => this.addLink()}>Attach link</solid-ui-button>
          </div>
          <p>Linked resources must already be accessible to participants.</p>
          ${this.error ? html`<p class="error" role="alert">${this.error}</p>` : nothing}
          ${!this.ready && !this.busy ? html`
            <solid-ui-button variant="secondary" @click=${() => { void this.loadInformation() }}>Retry loading information</solid-ui-button>
          ` : nothing}
          <div class="actions">
            <solid-ui-button variant="secondary" ?disabled=${this.busy} @click=${() => this.close()}>Cancel</solid-ui-button>
            <solid-ui-button variant="primary" ?disabled=${this.busy || !this.ready} @click=${() => { void this.save() }}>
              ${this.busy ? 'Please wait…' : 'Save information'}
            </solid-ui-button>
          </div>
        </solid-ui-dialog-content>
      </solid-ui-dialog>
    `
  }
}

customElements.define('questionnaire-information-dialog', QuestionnaireInformationDialog)
