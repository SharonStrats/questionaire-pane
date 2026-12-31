import { html, nothing } from 'lit'
import { customElement, showDialog, WebComponent } from 'solid-ui'
import { property, state } from 'lit/decorators.js'
import { sym, type LiveStore, type NamedNode } from 'rdflib'
import {
  deleteCatalogResource,
  addCatalogResource,
  loadCatalogResourceEntries,
  updateCatalogResource,
  type CatalogResourceEntry
} from '../../../service/workspaceCatalog'
import styles from './QuestionaireCatalogManager.styles.css'
import { userFacingError } from '../../../utils/errorHandling'
import QuestionaireCatalogDeleteDialog from './QuestionaireCatalogDeleteDialog'

import 'solid-ui/components/button'
import 'solid-ui/components/error-state'
import 'solid-ui/components/spinner'
import '~icons/lucide/check-circle-2'
import '~icons/lucide/alert-triangle'
import '~icons/lucide/pencil'
import '~icons/lucide/trash-2'
import '~icons/lucide/check'
import '~icons/lucide/x'

@customElement('questionaire-catalog-manager')
export default class QuestionaireCatalogManager extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor store: LiveStore | null = null

  @property({ attribute: false })
  accessor user: NamedNode | null = null

  @property({ type: String })
  accessor workspaceUrl = ''

  @state()
  private accessor entries: CatalogResourceEntry[] = []

  @state()
  private accessor loading = true

  @state()
  private accessor saving = false

  @state()
  private accessor status = ''

  @state()
  private accessor error = ''

  @state()
  private accessor editingUri = ''

  @state()
  private accessor editPath = ''

  @state()
  private accessor addPath = ''

  @state()
  private accessor addTitle = ''

  @state()
  private accessor addCollection = 'documents' as 'questionnaires' | 'published' | 'paragraphs' | 'essays' | 'study-modules' | 'documents' | 'study-decks'

  protected firstUpdated (): void {
    void this.refresh()
  }

  private async refresh (): Promise<void> {
    if (!this.store || !this.user || !this.workspaceUrl) {
      this.error = 'Your Questionnaires workspace is not available.'
      this.loading = false
      return
    }
    this.loading = true
    this.error = ''
    this.status = ''
    try {
      this.entries = await loadCatalogResourceEntries(this.store, this.user, this.workspaceUrl)
      this.status = `${this.entries.length} catalog ${this.entries.length === 1 ? 'entry' : 'entries'} loaded.`
    } catch (caught) {
      this.error = userFacingError(caught, 'Unable to load the catalog.', 'Unable to load the catalog.')
    } finally {
      this.loading = false
    }
  }

  private beginEdit (entry: CatalogResourceEntry): void {
    this.editingUri = entry.resource.uri
    this.editPath = entry.resource.uri.split('#', 1)[0]!
    this.error = ''
    this.status = ''
  }

  private cancelEdit (): void {
    this.editingUri = ''
    this.editPath = ''
  }

  private async saveEdit (): Promise<void> {
    if (!this.store || !this.user || !this.workspaceUrl || !this.editingUri) return
    const entry = this.entries.find(candidate => candidate.resource.uri === this.editingUri)
    if (!entry) {
      this.error = 'The catalog entry is no longer available.'
      return
    }
    this.saving = true
    this.error = ''
    try {
      await updateCatalogResource(
        this.store, this.user, this.workspaceUrl,
        this.editingUri, this.editPath, entry.title
      )
      if (!this.store.fetcher) throw new Error('Unable to check the updated resource: no Pod fetcher.')
      const updatedResource = sym(this.editPath)
      let exists = true
      try {
        await this.store.fetcher.load(updatedResource, { force: true, clearPreviousData: true })
      } catch {
        exists = false
      }
      this.entries = this.entries.map(candidate => candidate.resource.uri === this.editingUri
        ? { ...candidate, resource: updatedResource, exists, error: exists ? undefined : 'Resource could not be loaded.' }
        : candidate)
      this.cancelEdit()
      this.status = 'Catalog entry updated.'
    } catch (caught) {
      this.error = userFacingError(caught, 'Unable to update the catalog entry.', 'Unable to update the catalog entry.')
    } finally {
      this.saving = false
    }
  }

  private async deleteEntry (entry: CatalogResourceEntry): Promise<void> {
    if (!this.store || !this.user || !this.workspaceUrl) return
    this.saving = true
    this.error = ''
    try {
      await deleteCatalogResource(this.store, this.user, this.workspaceUrl, entry.resource.uri)
      await this.refresh()
      this.status = 'Catalog entry removed. The Pod resource was not deleted.'
    } finally {
      this.saving = false
    }
  }

  private async addEntry (): Promise<void> {
      if (!this.store || !this.user || !this.workspaceUrl) return
      this.saving = true
      this.error = ''
      try {
        await addCatalogResource(this.store, this.user, this.workspaceUrl, this.addPath, this.addTitle, this.addCollection)
        this.addPath = ''
        this.addTitle = ''
        await this.refresh()
        this.status = 'Resource added to the catalog.'
      } catch (caught) {
        this.error = userFacingError(caught, 'Unable to add the catalog entry.', 'Unable to add the catalog entry.')
      } finally {
        this.saving = false
      }
  }

  private removeEntry (entry: CatalogResourceEntry): void {
    showDialog<QuestionaireCatalogDeleteDialog>(QuestionaireCatalogDeleteDialog, {
      props: {
        entryTitle: entry.title,
        onConfirm: () => this.deleteEntry(entry)
      }
    })
  }

  private collectionLabel (collection: string): string {
    return {
      questionnaires: 'Questionnaire',
      published: 'Published questionnaire',
      paragraphs: 'Paragraph practice',
      essays: 'Essay practice',
      'study-modules': 'Study Module',
      results: 'Quiz result'
    }[collection] ?? collection
  }

  private groupedEntries (): Array<{ collection: string, entries: CatalogResourceEntry[] }> {
    const collections = Array.from(new Set(this.entries.map(entry => entry.collection)))
    return collections.map(collection => ({
      collection,
      entries: this.entries.filter(entry => entry.collection === collection)
    }))
  }

  render () {
    return html`
      <section class="catalog-manager" aria-labelledby="catalog-manager-title">
        <header class="catalog-header">
          <div>
            <span class="kicker">Workspace settings</span>
            <h1 id="catalog-manager-title">Manage catalog</h1>
            <p>Review the resources indexed in your catalog. Updating an entry changes the catalog link, not the Pod resource.</p>
          </div>
        </header>
        ${this.status ? html`<p class="status" role="status">${this.status}</p>` : nothing}
        ${this.error ? html`<p class="error" role="alert">${this.error}</p>` : nothing}
        <form class="entry-edit" @submit=${(event: SubmitEvent) => { event.preventDefault(); void this.addEntry() }}>
          <label>
            Resource URL
            <input aria-label="New resource URL" .value=${this.addPath}
              @input=${(event: Event) => { this.addPath = (event.target as HTMLInputElement).value }}>
          </label>
          <label>
            Title
            <input aria-label="New resource title" .value=${this.addTitle}
              @input=${(event: Event) => { this.addTitle = (event.target as HTMLInputElement).value }}>
          </label>
          <label>
            Type
            <select aria-label="New resource type" .value=${this.addCollection}
              @change=${(event: Event) => { this.addCollection = (event.target as HTMLSelectElement).value as typeof this.addCollection }}>
              <option value="documents">Document</option>
              <option value="questionnaires">Questionnaire or quiz</option>
              <option value="study-decks">Study cards</option>
              <option value="study-modules">Study Module</option>
              <option value="paragraphs">Practice paragraph</option>
              <option value="essays">Practice essay</option>
            </select>
          </label>
          <solid-ui-button type="submit" ?disabled=${this.saving || !this.addPath.trim() || !this.addTitle.trim()}>
            Add to catalog
          </solid-ui-button>
        </form>
        ${this.loading ? html`
          <div class="loading" role="status">
            <solid-ui-spinner></solid-ui-spinner>
            Checking catalog resources…
          </div>
        ` : this.entries.length ? html`
          ${this.groupedEntries().map(group => html`
            <section class="entry-group" aria-labelledby=${`catalog-group-${group.collection}`}>
              <h2 class="entry-group-title" id=${`catalog-group-${group.collection}`}>${this.collectionLabel(group.collection)}</h2>
              <div class="entries">
                ${group.entries.map(entry => html`
                  <article class="entry ${entry.exists ? '' : 'entry--missing'} ${this.editingUri === entry.resource.uri ? 'entry--editing' : ''}">
                    <div class="entry-status" aria-label=${entry.exists ? 'Resource found' : 'Resource not found'}>
                      ${entry.exists
                        ? html`<icon-lucide-check-circle-2 aria-hidden="true"></icon-lucide-check-circle-2>`
                        : html`<icon-lucide-alert-triangle aria-hidden="true"></icon-lucide-alert-triangle>`}
                    </div>
                    <div class="entry-details">
                      ${this.editingUri === entry.resource.uri
                        ? html`
                          <div class="entry-edit">
                            <label>
                              Resource URL
                              <input aria-label="Resource URL" .value=${this.editPath}
                                @input=${(event: Event) => { this.editPath = (event.target as HTMLInputElement).value }}>
                            </label>
                          </div>
                        `
                        : html`<h3><a href=${entry.resource.uri.split('#', 1)[0]!} target="_blank" rel="noreferrer">${entry.title}</a></h3>`}
                      ${entry.exists ? nothing : html`
                        <solid-ui-error-state
                          title="Resource not found"
                          message="This resource could not be found. Edit the URL or remove this catalog entry.">
                        </solid-ui-error-state>
                      `}
                    </div>
                    <div class="entry-actions">
                      ${this.editingUri === entry.resource.uri
                        ? html`
                          <solid-ui-button variant="ghost" aria-label="Cancel editing catalog entry"
                            ?disabled=${this.saving} @click=${this.cancelEdit}>
                            <icon-lucide-x slot="icon" aria-hidden="true"></icon-lucide-x>
                          </solid-ui-button>
                          <solid-ui-button variant="ghost" aria-label="Save catalog entry"
                            ?disabled=${this.saving} @click=${() => { void this.saveEdit() }}>
                            <icon-lucide-check slot="icon" aria-hidden="true"></icon-lucide-check>
                          </solid-ui-button>
                        `
                        : html`
                          <solid-ui-button variant="ghost" aria-label="Edit catalog entry"
                            ?disabled=${this.saving} @click=${() => this.beginEdit(entry)}>
                            <icon-lucide-pencil slot="icon" aria-hidden="true"></icon-lucide-pencil>
                          </solid-ui-button>
                          <solid-ui-button variant="ghost" aria-label="Remove catalog entry"
                            ?disabled=${this.saving} @click=${() => { void this.removeEntry(entry) }}>
                            <icon-lucide-trash-2 slot="icon" aria-hidden="true"></icon-lucide-trash-2>
                          </solid-ui-button>
                        `}
                    </div>
                  </article>
                `)}
              </div>
            </section>
          `)}
        ` : html`
          <div class="empty">
            <h2>Your catalog is empty</h2>
            <p>Resources you create or add to your workspace will appear here.</p>
          </div>
        `}
      </section>
    `
  }
}
