import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { QuestionnaireEntry, SharedQuestionnaireEntry } from '../../../standalone/library'

import '~icons/lucide/file-check-corner'
import '~icons/lucide/users'
import '~icons/lucide/printer'

@customElement('questionaire-quiz-row')
export default class QuestionaireQuizRow extends WebComponent {
  @property({ attribute: false })
  accessor entry: QuestionnaireEntry | undefined

  @property({ type: Boolean })
  accessor showingShared = false

  @property({ attribute: false })
  accessor publishedEntries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor quizAverages: Record<string, number> = {}

  @property({ attribute: false })
  accessor liveGameEndpoint = ''

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchAction (name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }))
  }

  render () {
    const entry = this.entry
    if (!entry) return html``
    const type = entry.kind === 'survey' ? 'survey' : 'quiz'
    const sharedEntry = entry as SharedQuestionnaireEntry
    const owned = this.publishedEntries.some(candidate => candidate.subject.uri === entry.subject.uri)

    return html`
      <div class="questionaire-home-quiz-row">
        <div class="questionaire-home-card-icon"><icon-lucide-file-check-corner aria-hidden="true"></icon-lucide-file-check-corner></div>
        <div class="questionaire-home-quiz-copy">
          <strong>${entry.title}</strong>
          <span>Latest published version · ${entry.questionCount} questions</span>
        </div>
        ${this.quizAverages[entry.subject.uri] !== undefined
          ? html`<span class="questionaire-home-average questionaire-home-average--inline">AVG ${this.quizAverages[entry.subject.uri]}%</span>`
          : ''}
        <div class="questionaire-home-quiz-actions">
          ${this.showingShared && !sharedEntry.stored ? html`
            <button class="questionaire-home-store-button" type="button"
              @click=${() => this.dispatchAction('questionaire-home-store', sharedEntry)}>
              Store for me
            </button>
          ` : ''}
          ${this.liveGameEndpoint && entry.kind === 'quiz' ? html`
            <button class="questionaire-home-live-button" type="button"
              @click=${() => this.dispatchAction('questionaire-home-play-together', entry)}>
              Play together
            </button>
          ` : ''}
          ${owned ? html`
            <button class="questionaire-home-share-button" type="button"
              aria-label=${`Share ${entry.title}`}
              @click=${() => this.dispatchAction('questionaire-home-share-quiz', entry.subject.uri)}>
              <icon-lucide-users aria-hidden="true"></icon-lucide-users>
            </button>
          ` : ''}
          ${type === 'quiz' ? html`
            <button class="questionaire-home-share-button" type="button"
              aria-label=${`Print ${entry.title}`}
              @click=${() => this.dispatchAction('questionaire-home-print-resource', {
                resource: entry.subject,
                title: entry.title,
                kind: 'quiz'
              })}>
              <icon-lucide-printer aria-hidden="true"></icon-lucide-printer>
            </button>
          ` : ''}
          <button class="questionaire-home-take-button" type="button"
            @click=${() => this.dispatchAction('questionaire-home-open', entry.subject)}>
            Take ${type} →
          </button>
        </div>
      </div>
    `
  }
}
