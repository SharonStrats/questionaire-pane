import { html, nothing } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import {
  loadQuestionnaireResultDetails,
  loadQuestionnaireResults,
  type QuestionnaireResultHistoryEntry,
  type QuestionnaireResultSummary
} from '../../../service/questionnaireResults'
import type { EnglishPracticeAttempt } from '../../../service/englishPracticePersistence'
import styles from './QuestionaireResultsPage.styles.css'
import 'solid-ui/components/spinner'
import '~icons/lucide/arrow-left'
import '~icons/lucide/chevron-right'
import '~icons/lucide/file-check-corner'

@customElement('questionaire-results-page')
export default class QuestionaireResultsPage extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor user: NamedNode | null = null

  @property({ attribute: false })
  accessor store: LiveStore | null = null

  @property({ attribute: false })
  accessor writingAttempts: EnglishPracticeAttempt[] = []

  @property({ type: Boolean })
  accessor loadingWritingPractice = false

  @state()
  private accessor entries: QuestionnaireResultSummary[] | undefined

  @state()
  private accessor listError = false

  @state()
  private accessor detailError = false

  @state()
  private accessor loadingAttempt: QuestionnaireResultSummary | undefined

  @state()
  private accessor selected: QuestionnaireResultHistoryEntry | undefined

  protected firstUpdated (): void {
    void this.loadEntries()
  }

  private async loadEntries (): Promise<void> {
    this.listError = false
    try {
      if (!this.store || !this.user) throw new Error('Quiz history requires a signed-in user and store.')
      this.entries = await loadQuestionnaireResults(this.store, this.user)
    } catch {
      this.listError = true
    }
  }

  private async select (entry: QuestionnaireResultSummary): Promise<void> {
    if (this.loadingAttempt) return
    this.loadingAttempt = entry
    this.detailError = false
    try {
      if (!this.store) throw new Error('Quiz attempt review requires a Solid store.')
      this.selected = await loadQuestionnaireResultDetails(this.store, entry)
    } catch {
      this.detailError = true
    } finally {
      this.loadingAttempt = undefined
    }
    if (this.selected) {
      await this.updateComplete
      this.renderRoot.querySelector<HTMLElement>('h1')?.focus()
    }
  }

  private async back (): Promise<void> {
    const index = this.entries?.findIndex(entry => entry.container.uri === this.selected?.container.uri) ?? -1
    this.selected = undefined
    await this.updateComplete
    this.renderRoot.querySelectorAll<HTMLButtonElement>('.attempt-card').item(index)?.focus()
  }

  private formatScore (entry: QuestionnaireResultSummary): string {
    return entry.earnedPoints !== undefined && entry.availablePoints !== undefined
      ? `Score: ${entry.earnedPoints} / ${entry.availablePoints}` : 'Score unavailable'
  }

  private renderAnswerLines (answers: string[]) {
    return answers.length > 1
      ? html`<ul class="answer-lines">${answers.map(answer => html`<li>${answer}</li>`)}</ul>`
      : html`<p>${answers[0] ?? 'No answer'}</p>`
  }

  private renderLoading (label: string) {
    return html`
      <div class="loading-overlay" role="status">
        <solid-ui-spinner aria-hidden="true"></solid-ui-spinner>
        <p>${label}</p>
      </div>
    `
  }

  private renderWritingSection (practiceType: 'paragraph' | 'essay') {
    const attempts = this.writingAttempts.filter(attempt => attempt.practiceType === practiceType)
    const label = practiceType === 'paragraph' ? 'Paragraphs' : 'Essays'
    return html`
      <section class="writing-results-section" aria-labelledby="${practiceType}-results-heading">
        <div class="writing-results-heading">
          <div>
            <p class="kicker">${label}</p>
            <h2 id="${practiceType}-results-heading">${label} and feedback</h2>
          </div>
          <span class="writing-results-count">${this.loadingWritingPractice ? 'Loading…' : `${attempts.length} saved`}</span>
        </div>
        ${this.loadingWritingPractice
          ? html`<div aria-busy="true">${this.renderLoading(`Loading saved ${practiceType} feedback…`)}</div>`
          : attempts.length ? html`
          <div class="writing-results-list">
            ${attempts.map(attempt => html`
              <article class="writing-result-card">
                <div class="writing-result-meta">
                  <strong>${attempt.prompt}</strong>
                  <time datetime=${attempt.createdAt}>${new Date(attempt.createdAt).toLocaleString()}</time>
                </div>
                <p class="writing-result-response">${attempt.response}</p>
                <p class="writing-result-feedback">${attempt.feedback.overallFeedback}</p>
                <button type="button" class="writing-result-detail-button"
                  @click=${() => this.dispatchEvent(new CustomEvent('questionaire-home-open-english', {
                    bubbles: true,
                    composed: true,
                    detail: attempt
                  }))}>
                  Review full feedback <span aria-hidden="true">›</span>
                </button>
              </article>
            `)}
          </div>
        ` : html`<p class="notice">No saved ${practiceType} attempts yet.</p>`}
      </section>
    `
  }

  render () {
    if (this.selected) {
      const { title, questionsToReview, unavailableResponses } = this.selected
      return html`
        <section aria-labelledby="results-heading">
          <button type="button" class="back-button" @click=${this.back}>
            <icon-lucide-arrow-left aria-hidden="true"></icon-lucide-arrow-left> Back to results
          </button>
          <header class="page-heading">
            <div>
              <p class="kicker">Saved quiz attempt</p>
              <h1 id="results-heading" tabindex="-1">${title}</h1>
            </div>
            <span class="score">${this.formatScore(this.selected)}</span>
          </header>
          ${unavailableResponses > 0 ? html`
            <p class="notice">Some saved responses are unavailable. The score above is the original saved score.</p>
          ` : nothing}
          ${questionsToReview.length ? html`
            <h2 class="review-heading">Answers to practise</h2>
            <ol class="cards" role="list">
              ${questionsToReview.map((review, index) => html`
                <li>
                  <article class="review-card">
                    <p class="kicker">Review ${index + 1} of ${questionsToReview.length}</p>
                    <h3>${review.title}</h3>
                    <div class="comparison">
                      <div class="answer">
                        <h4>Your answer</h4>
                        ${review.drawing
                          ? html`<img src=${review.drawing} alt="Your saved drawing">`
                          : this.renderAnswerLines(review.answers)}
                      </div>
                      <div class="answer expected">
                        <h4>Quiz answer key</h4>
                        ${this.renderAnswerLines(review.correctAnswers.length ? review.correctAnswers : ['Reference answer unavailable.'])}
                      </div>
                    </div>
                    ${review.answerReview.length ? html`
                      <div class="answer-breakdown">
                        <h4>What happened</h4>
                        <ul>
                          ${review.answerReview.map(item => html`
                            <li class=${item.correct ? 'correct' : 'incorrect'}>
                              <span class="answer-status" aria-label=${item.correct ? 'Correct' : 'Incorrect'}>
                                ${item.correct ? '✓' : '×'}
                              </span>
                              <span class="answer-review-label">${item.label}</span>
                              <span class="answer-review-values">
                                <span>${item.answer}</span>
                                <span class="answer-review-arrow" aria-hidden="true">→</span>
                                <span>${item.expected}</span>
                              </span>
                            </li>
                          `)}
                        </ul>
                      </div>
                    ` : nothing}
                    ${review.aiEvaluation?.feedback ? html`
                      <div class="ai-feedback" role="note">
                        <h4>AI evaluation</h4>
                        <p>${review.aiEvaluation.feedback}</p>
                        <span>Score: ${review.aiEvaluation.score} / ${review.aiEvaluation.maxScore}</span>
                      </div>
                    ` : nothing}
                    ${review.explanation ? html`<p class="explanation"><strong>Why this matters:</strong> ${review.explanation}</p>` : nothing}
                  </article>
                </li>
              `)}
            </ol>
          ` : html`<p class="notice">No saved incorrect answers are available to review.</p>`}
        </section>
      `
    }

    const loadingLabel = this.loadingAttempt
      ? `Loading ${this.loadingAttempt.title}…`
      : this.entries === undefined && !this.listError ? 'Loading saved quiz results…' : undefined

    return html`
      <section aria-labelledby="results-heading">
        <header class="page-heading">
          <div>
            <p class="kicker">Your learning history</p>
            <h1 id="results-heading">Review quiz results</h1>
            <p class="description">Open a saved attempt to see which answers to practise next.</p>
          </div>
        </header>
        <div class="results-content">
          ${loadingLabel ? this.renderLoading(loadingLabel) : nothing}
          <div aria-busy=${Boolean(loadingLabel)}>
            ${this.listError ? html`
              <p role="alert">Saved quiz results could not be loaded.</p>
              <button type="button" @click=${this.loadEntries}>Try again</button>
            ` : this.entries?.length ? html`
              ${this.detailError ? html`<p role="alert">This attempt could not be opened. Select it to try again.</p>` : nothing}
              <ul class="cards" role="list">
                ${this.entries.map(entry => html`
                  <li>
                    <button class="attempt-card" type="button" ?disabled=${Boolean(this.loadingAttempt)} @click=${() => this.select(entry)}>
                      <span class="attempt-icon" aria-hidden="true"><icon-lucide-file-check-corner></icon-lucide-file-check-corner></span>
                      <span class="attempt-info">
                        <strong>${entry.title}</strong>
                        ${entry.createdAt && Number.isFinite(Date.parse(entry.createdAt))
                          ? html`<time datetime=${entry.createdAt}>${new Date(entry.createdAt).toLocaleString(undefined, {
                            dateStyle: 'medium', timeStyle: 'short'
                          })}</time>`
                          : html`<span>Saved attempt</span>`}
                      </span>
                      <span class="score">${this.formatScore(entry)}</span>
                      <icon-lucide-chevron-right aria-hidden="true"></icon-lucide-chevron-right>
                    </button>
                  </li>
                `)}
              </ul>
            ` : this.entries ? html`<p role="status">No saved quiz results yet.</p>` : nothing}
          </div>
        </div>
        ${this.renderWritingSection('paragraph')}
        ${this.renderWritingSection('essay')}
      </section>
    `
  }
}
