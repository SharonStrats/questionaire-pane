import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { WorkspaceDocument } from '../../../service/workspaceDocuments'
import cardFolderIcon from '../../../assets/questionnaire-home/card-folder.svg'
import '~icons/lucide/file-text'
import '~icons/lucide/share-2'
import '~icons/lucide/calendar-plus'
import '~icons/lucide/printer'
import 'solid-ui/components/spinner'
import 'solid-ui/components/button'

@customElement('questionaire-documents')
export default class QuestionaireDocuments extends WebComponent {
  @property({ attribute: false })
  accessor documents: WorkspaceDocument[] = []

  @property({ type: Boolean })
  accessor loading = false

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private groupedDocuments (): Array<[string, WorkspaceDocument[]]> {
    const groups = new Map<string, WorkspaceDocument[]>()
    this.documents.forEach(document => groups.set(document.folder, [...(groups.get(document.folder) ?? []), document]))
    return [...groups.entries()]
  }

  render () {
    return html`
      <section class="questionaire-home-files" aria-labelledby="questionaire-documents-heading">
        <div class="questionaire-home-section-heading">
          <div>
            <h2 id="questionaire-documents-heading">Documents <span>${this.groupedDocuments().length}</span></h2>
            <p>Documents saved in your catalog, organized by folder.</p>
          </div>
          <solid-ui-button type="button" variant="primary"
            @click=${() => this.dispatchEvent(new CustomEvent('questionaire-home-open-catalog', {
              bubbles: true, composed: true
            }))}>
            Add a document
          </solid-ui-button>
        </div>
        ${this.loading ? html`
          <p role="status" class="questionaire-home-status questionaire-home-loading">
            <solid-ui-spinner label="Loading documents"></solid-ui-spinner>
            <span>Loading documents…</span>
          </p>
        ` : html`<div class="questionaire-home-file-grid">
          ${this.groupedDocuments().map(([folder, documents]) => html`
            <div class="questionaire-home-file-group">
              <div class="questionaire-home-file-group-heading">
                <img src=${cardFolderIcon} alt="" aria-hidden="true">
                <span>${folder}</span><small>${documents.length} item${documents.length === 1 ? '' : 's'}</small>
              </div>
              <div class="questionaire-home-file-group-cards">
                ${documents.map(document => html`
                  <article class="questionaire-home-card">
                    <div class="questionaire-home-card-heading">
                      <div class="questionaire-home-card-icon"><icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text></div>
                      <div class="questionaire-home-card-copy">
                        <a class="questionaire-home-card-title" href=${document.resource.uri} target="_blank" rel="noopener noreferrer">
                          ${document.title}
                        </a>
                        <span class="questionaire-home-kind">${document.mediaType ?? 'document'}</span>
                      </div>
                    </div>
                    <div class="questionaire-home-document-actions">
                      ${document.notification && !document.stored ? html`
                        <button type="button" class="questionaire-home-share-button"
                          @click=${() => this.dispatchEvent(new CustomEvent('questionaire-home-store-document', {
                            bubbles: true, composed: true, detail: document
                          }))}>
                          Add to My Documents
                        </button>
                      ` : ''}
                      <button type="button" class="questionaire-home-document-action"
                        aria-label=${`Assign ${document.title}`} title="Assign task"
                        @click=${() => this.dispatchEvent(new CustomEvent('questionaire-home-assign-document', {
                          bubbles: true, composed: true, detail: document
                        }))}>
                        <icon-lucide-calendar-plus aria-hidden="true"></icon-lucide-calendar-plus>
                      </button>
                      <button type="button" class="questionaire-home-document-action"
                        aria-label=${`Print ${document.title}`} title="Print document"
                        @click=${() => this.dispatchEvent(new CustomEvent('questionaire-home-print-resource', {
                          bubbles: true, composed: true, detail: { resource: document.resource, title: document.title }
                        }))}>
                        <icon-lucide-printer aria-hidden="true"></icon-lucide-printer>
                      </button>
                      <button type="button" class="questionaire-home-document-action"
                        aria-label=${`Share ${document.title}`} title="Share document"
                        @click=${() => this.dispatchEvent(new CustomEvent('questionaire-home-share-document', {
                          bubbles: true, composed: true, detail: document
                        }))}>
                        <icon-lucide-share-2 aria-hidden="true"></icon-lucide-share-2>
                      </button>
                    </div>
                  </article>
                `)}
              </div>
            </div>
          `)}
          ${this.documents.length === 0 ? html`<p>No documents have been added to this workspace yet.</p>` : ''}
        </div>`}
      </section>
    `
  }
}
