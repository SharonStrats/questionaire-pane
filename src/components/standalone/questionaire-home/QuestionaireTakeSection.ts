import { html, nothing } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { QuestionnaireEntry } from '../../../standalone/library'

import '~icons/lucide/play'
import '~icons/lucide/users'
import '~icons/lucide/share-2'
import '~icons/lucide/calendar-plus'
import '~icons/lucide/printer'

@customElement('questionaire-take-section')
export default class QuestionaireTakeSection extends WebComponent {
  @property({ attribute: false })
  accessor entries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor publishedEntries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor quizAverages: Record<string, number> = {}

  @property({ attribute: false })
  accessor liveGameEndpoint = ''

  @property({ type: Boolean })
  accessor showAll = false

  @property({ type: Boolean })
  accessor showTrackerAction = false

  @property({ type: String })
  accessor sectionTitle = 'Quizzes to take'

  @property({ type: String })
  accessor sectionDescription = 'Shared with you and ready to start'

  @property({ type: String })
  accessor emptyTitle = 'No quizzes are ready yet'

  @property({ type: String })
  accessor emptyDescription = 'Create one or ask someone to share a quiz with you.'

  @state()
  private accessor displayingAll = false

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchAction (name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }))
  }

  private renderTakeCard (entry: QuestionnaireEntry, index: number) {
    const tone = ['violet', 'coral', 'teal'][index % 3]
    const average = this.quizAverages[entry.subject.uri]
    const owned = this.publishedEntries.some(candidate => candidate.subject.uri === entry.subject.uri)
    return html`
      <article class="questionaire-home-take-card">
        <div class="questionaire-home-take-art questionaire-home-take-art--${tone}">
          <span>${entry.kind === 'survey' ? 'Survey' : 'Quiz'}</span>
          <strong>${index + 1}</strong>
          ${average !== undefined ? html`<span class="questionaire-home-average">AVG ${average}%</span>` : nothing}
        </div>
        <div class="questionaire-home-take-copy">
          <span class="questionaire-home-take-subject">${entry.kind === 'survey' ? 'SURVEY' : 'QUIZ'}</span>
          <button class="questionaire-home-take-title" type="button"
            @click=${() => this.dispatchAction('questionaire-home-open', entry.subject)}>
            ${entry.title}
          </button>
          <p>${entry.description || `${entry.questionCount} questions ready to try`}</p>
          <div class="questionaire-home-take-meta">
            <span>${entry.questionCount} questions</span>
            <div class="questionaire-home-take-actions">
              <button type="button" aria-label="Take quiz"
                @click=${() => this.dispatchAction('questionaire-home-open', entry.subject)}>
                <icon-lucide-play aria-hidden="true"></icon-lucide-play>
              </button>
              ${this.liveGameEndpoint && entry.kind === 'quiz' ? html`
                <button type="button" aria-label="Play live quiz"
                  @click=${() => this.dispatchAction('questionaire-home-play-together', entry)}>
                  <icon-lucide-users aria-hidden="true"></icon-lucide-users>
                </button>
              ` : nothing}
              ${owned ? html`
                <button type="button" aria-label=${`Share ${entry.title}`}
                  @click=${() => this.dispatchAction('questionaire-home-share-quiz', entry.subject.uri)}>
                  <icon-lucide-share-2 aria-hidden="true"></icon-lucide-share-2>
                </button>
              ` : nothing}
              ${entry.kind === 'quiz' ? html`
                <button type="button" aria-label=${`Print ${entry.title}`}
                  @click=${() => this.dispatchAction('questionaire-home-print-resource', {
                    resource: entry.subject,
                    title: entry.title,
                    kind: 'quiz'
                  })}>
                  <icon-lucide-printer aria-hidden="true"></icon-lucide-printer>
                </button>
              ` : nothing}
              ${this.showTrackerAction && entry.kind === 'quiz' ? html`
                <button type="button" aria-label=${`Add ${entry.title} to tracker`}
                  @click=${() => this.dispatchAction('questionaire-home-add-to-tracker', entry)}>
                  <icon-lucide-calendar-plus aria-hidden="true"></icon-lucide-calendar-plus>
                </button>
              ` : nothing}
            </div>
          </div>
        </div>
      </article>
    `
  }

  render () {
    const displayingAll = this.showAll || this.displayingAll
    return html`
      <section class="questionaire-home-take-section" aria-labelledby="questionnaires-to-take">
        <div class="questionaire-home-take-heading">
          <div>
            <span class="questionaire-home-kicker">Ready when you are</span>
            <h2 id="questionnaires-to-take">${this.sectionTitle} <span>${this.entries.length}</span></h2>
            <p>${this.sectionDescription}</p>
          </div>
          <div class="questionaire-home-take-actions">
            ${!displayingAll ? html`
              <button type="button" aria-expanded="false" @click=${() => { this.displayingAll = true }}>
                See all <span aria-hidden="true">→</span>
              </button>
            ` : nothing}
          </div>
        </div>
        ${this.entries.length
          ? html`<div class="questionaire-home-take-grid">${(displayingAll ? this.entries : this.entries.slice(0, 6)).map((entry, index) => this.renderTakeCard(entry, index))}</div>`
          : html`<div class="questionaire-home-take-empty">
              <strong>${this.emptyTitle}</strong>
              <span>${this.emptyDescription}</span>
            </div>`}
      </section>
    `
  }
}
