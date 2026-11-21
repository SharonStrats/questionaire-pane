import { customElement, DialogComponent } from 'solid-ui'
import { html, nothing } from 'lit'
import { property, state } from 'lit/decorators.js'
import type { NamedNode } from 'rdflib'
import type { QuestionnaireEntry } from '../../../standalone/library'
import styles from './QuestionnaireAccessSelectionDialog.styles.css'
import 'solid-ui/components/button'
import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-footer'
import 'solid-ui/components/dialog-header'
import '~icons/lucide/file-check-corner'
import '~icons/lucide/share-2'
import '~icons/lucide/x'

export interface QuestionnaireManageAccessDetail {
  subjects: NamedNode[]
  studyDeckUris: string[]
}

interface StudyDeckSelection {
  uri: string
  title: string
  cardCount: number
}

@customElement('questionaire-questionnaire-access-selection-dialog')
export default class QuestionnaireAccessSelectionDialog extends DialogComponent<void> {
  static styles = styles

  @property({ attribute: false })
  accessor publishedEntries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor studyDecks: StudyDeckSelection[] = []

  /**
   * The existing access-control dialog remains responsible for ACL operations.
   * This callback only hands its selected subjects to the host.
   */
  onManageAccess: ((selection: QuestionnaireManageAccessDetail) => void) | undefined

  @state()
  private accessor selectedUris: Set<string> = new Set()

  @state()
  private accessor activeTab: 'all' | 'quizzes' | 'study-cards' = 'all'

  private toggleSubject (subject: NamedNode, checked: boolean): void {
    const selected = new Set(this.selectedUris)
    if (checked) selected.add(subject.uri)
    else selected.delete(subject.uri)
    this.selectedUris = selected
  }

  private toggleAll (checked: boolean): void {
    const visibleUris = this.visibleUris
    const selected = new Set(this.selectedUris)
    visibleUris.forEach(uri => checked ? selected.add(uri) : selected.delete(uri))
    this.selectedUris = selected
  }

  private get visibleUris (): string[] {
    if (this.activeTab === 'quizzes') return this.publishedEntries.map(entry => entry.subject.uri)
    if (this.activeTab === 'study-cards') return this.studyDecks.map(deck => deck.uri)
    return [...this.publishedEntries.map(entry => entry.subject.uri), ...this.studyDecks.map(deck => deck.uri)]
  }

  private manageAccess (): void {
    const subjects = this.publishedEntries
      .filter(entry => this.selectedUris.has(entry.subject.uri))
      .map(entry => entry.subject)
    const studyDeckUris = this.studyDecks
      .filter(deck => this.selectedUris.has(deck.uri))
      .map(deck => deck.uri)
    if (!subjects.length && !studyDeckUris.length) return

    this.onManageAccess?.({ subjects, studyDeckUris })
    this.dispatchEvent(new CustomEvent<QuestionnaireManageAccessDetail>('questionaire-manage-access', {
      bubbles: true,
      composed: true,
      detail: { subjects, studyDeckUris }
    }))
    this.close()
  }

  protected render () {
    const visibleUris = this.visibleUris
    const visibleSelectedCount = visibleUris.filter(uri => this.selectedUris.has(uri)).length
    const selectedCount = this.selectedUris.size
    const allSelected = visibleUris.length > 0 && visibleSelectedCount === visibleUris.length

    return html`
      <solid-ui-dialog>
        <solid-ui-dialog-header slot="header" class="access-header">
          <span class="access-header-icon"><icon-lucide-share-2 aria-hidden="true"></icon-lucide-share-2></span>
          <span class="access-header-copy">
            <small>Your library</small>
            <h1>Manage access</h1>
          </span>
          <solid-ui-button class="access-close" variant="ghost" aria-label="Close dialog" title="Close dialog"
            @click=${() => this.close()}>
            <icon-lucide-x slot="icon" aria-hidden="true"></icon-lucide-x>
          </solid-ui-button>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          <p class="intro">Choose the published quizzes and study-card sets you want to share.</p>
          <div class="tabs" role="tablist" aria-label="Library filters">
            <button class="tab ${this.activeTab === 'all' ? 'tab--active' : ''}" type="button" role="tab" aria-selected=${this.activeTab === 'all'} @click=${() => { this.activeTab = 'all' }}>All <b>${this.publishedEntries.length + this.studyDecks.length}</b></button>
            <button class="tab ${this.activeTab === 'quizzes' ? 'tab--active' : ''}" type="button" role="tab" aria-selected=${this.activeTab === 'quizzes'} @click=${() => { this.activeTab = 'quizzes' }}>Quizzes <b>${this.publishedEntries.length}</b></button>
            <button class="tab ${this.activeTab === 'study-cards' ? 'tab--active' : ''}" type="button" role="tab" aria-selected=${this.activeTab === 'study-cards'} @click=${() => { this.activeTab = 'study-cards' }}>Study cards <b>${this.studyDecks.length}</b></button>
          </div>
            <label class="select-all">
              <input
                type="checkbox"
                ?disabled=${visibleUris.length === 0}
                .checked=${allSelected}
                .indeterminate=${visibleSelectedCount > 0 && !allSelected}
                @change=${(event: Event) => this.toggleAll((event.target as HTMLInputElement).checked)}>
              <span><strong>Select all shown</strong></span>
              <small>${visibleUris.length} items</small>
            </label>
            <div class="entries" aria-label="Items available to share">
              ${visibleUris.length === 0 ? html`<p class="status" role="status">No items are available in this category.</p>` : nothing}
              ${this.activeTab !== 'study-cards' ? this.publishedEntries.map((entry, index) => html`
                <div class="entry ${this.selectedUris.has(entry.subject.uri) ? 'entry--selected' : ''}">
                  <input
                    id=${`questionnaire-${entry.subject.uri}`}
                    type="checkbox"
                    .checked=${this.selectedUris.has(entry.subject.uri)}
                    @change=${(event: Event) => this.toggleSubject(entry.subject, (event.target as HTMLInputElement).checked)}>
                  <label for=${`questionnaire-${entry.subject.uri}`}>
                    <span class="entry-art entry-art--${index % 3}"><icon-lucide-file-check-corner aria-hidden="true"></icon-lucide-file-check-corner></span>
                    <span class="entry-copy">
                      <strong class="entry-title">${entry.title}</strong>
                      <small class="entry-subtitle">Quiz · ${entry.questionCount} questions</small>
                    </span>
                    <span class="entry-kind">Quiz</span>
                  </label>
                </div>
              `) : nothing}
              ${this.activeTab !== 'quizzes' ? this.studyDecks.map((deck, index) => html`
                <div class="entry ${this.selectedUris.has(deck.uri) ? 'entry--selected' : ''}">
                  <input id=${`study-deck-${deck.uri}`} type="checkbox" .checked=${this.selectedUris.has(deck.uri)}
                    @change=${(event: Event) => this.toggleSubject({ uri: deck.uri } as NamedNode, (event.target as HTMLInputElement).checked)}>
                  <label for=${`study-deck-${deck.uri}`}>
                    <span class="entry-art entry-art--${(index + 1) % 3}"><icon-lucide-file-check-corner aria-hidden="true"></icon-lucide-file-check-corner></span>
                    <span class="entry-copy"><strong class="entry-title">${deck.title}</strong><small class="entry-subtitle">Study cards · ${deck.cardCount} cards</small></span>
                    <span class="entry-kind">Cards</span>
                  </label>
                </div>
              `) : nothing}
            </div>
            <div class="selection-summary">
              <strong>${selectedCount} selected</strong>
              <small>Only published items can be shared</small>
            </div>
        </solid-ui-dialog-content>
        <solid-ui-dialog-footer slot="footer">
          <solid-ui-button variant="primary" ?disabled=${selectedCount === 0} @click=${() => this.manageAccess()}>
            <icon-lucide-share-2 slot="left-icon" aria-hidden="true"></icon-lucide-share-2>
            Manage access
          </solid-ui-button>
        </solid-ui-dialog-footer>
      </solid-ui-dialog>
    `
  }
}
