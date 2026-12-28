import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { EnglishPracticeAttempt, EnglishPracticeDraft, EnglishPracticeType } from '../../../service/englishPracticePersistence'
import type { EssayFeedback } from '../../../service/essayFeedbackClient'

@customElement('questionaire-english-practice-history')
export default class EnglishPracticeHistory extends WebComponent {
  @property({ attribute: false })
  accessor attempts: EnglishPracticeAttempt[] = []

  @property({ attribute: false })
  accessor drafts: EnglishPracticeDraft[] = []

  @property({ type: Boolean })
  accessor loadingAttempts = false

  @property({ type: Boolean })
  accessor loadingDrafts = false

  @property({ type: String })
  accessor historyFilter: 'all' | EnglishPracticeType = 'all'

  @property({ type: String })
  accessor view: 'history' | 'drafts' = 'history'

  @property({ attribute: false })
  accessor feedbackScore: (feedback: EssayFeedback) => number | undefined = () => undefined

  @property({ attribute: false })
  accessor promptForDraft: (draft: EnglishPracticeDraft) => string = () => 'Saved writing draft'

  @property({ attribute: false })
  accessor onBack: () => void = () => {}

  @property({ attribute: false })
  accessor onFilter: (filter: 'all' | EnglishPracticeType) => void = () => {}

  @property({ attribute: false })
  accessor onReview: (attempt: EnglishPracticeAttempt) => void = () => {}

  @property({ attribute: false })
  accessor onContinue: (draft: EnglishPracticeDraft) => void = () => {}

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private get filteredAttempts (): EnglishPracticeAttempt[] {
    return this.historyFilter === 'all'
      ? this.attempts
      : this.attempts.filter(attempt => attempt.practiceType === this.historyFilter)
  }

  private attemptWordCount (attempt: EnglishPracticeAttempt): number {
    return attempt.response.trim() ? attempt.response.trim().split(/\s+/).length : 0
  }

  private draftWordCount (draft: EnglishPracticeDraft): number {
    return draft.response.trim() ? draft.response.trim().split(/\s+/).length : 0
  }

  render () {
    const filteredAttempts = this.filteredAttempts
    const scoredAttempts = this.attempts
      .map(attempt => this.feedbackScore(attempt.feedback))
      .filter((score): score is number => score !== undefined)
    const averageScore = scoredAttempts.length
      ? Math.round(scoredAttempts.reduce((total, score) => total + score, 0) / scoredAttempts.length)
      : undefined

    return html`
      ${this.view === 'history' ? this.renderAttempts(filteredAttempts, averageScore) : this.renderDrafts()}
    `
  }

  private renderAttempts (filteredAttempts: EnglishPracticeAttempt[], averageScore: number | undefined) {
    return html`
      <section class="english-practice-history" aria-labelledby="english-attempts-heading">
        <div class="english-practice-history-heading">
          <div>
            <span class="english-practice-label">English learning history</span>
            <h2 id="english-attempts-heading">My English attempts</h2>
            <p>See what is improving and choose a response to revisit.</p>
          </div>
          <button type="button" @click=${this.onBack}>Back to practice</button>
        </div>
        <div class="english-practice-history-stats" aria-label="English practice summary">
          <div><strong>${this.attempts.length}</strong><span>Total attempts</span></div>
          <div><strong>${averageScore ?? '—'}</strong><span>Average score</span></div>
          <div><strong>${new Set(this.attempts.map(attempt => attempt.practiceType)).size}</strong><span>Practice types</span></div>
        </div>
        <div class="english-practice-history-toolbar">
          <div><h3>Recent feedback</h3><p>Your saved writing and feedback, stored privately in your Pod.</p></div>
          <div class="english-practice-history-filters" role="group" aria-label="Filter attempts">
            ${(['all', 'paragraph', 'essay'] as const).map(filter => html`
              <button type="button" ?aria-pressed=${this.historyFilter === filter}
                class=${this.historyFilter === filter ? 'selected' : ''}
                @click=${() => this.onFilter(filter)}>
                ${filter === 'all' ? 'All' : filter === 'paragraph' ? 'Paragraph' : 'Essay'}
              </button>
            `)}
          </div>
        </div>
        ${this.loadingAttempts ? html`<p role="status">Loading your English attempts…</p>` : nothing}
        ${!this.loadingAttempts && this.attempts.length === 0
          ? html`<p>You do not have any saved English attempts yet. Get AI feedback on a paragraph or essay to start your history.</p>` : nothing}
        ${!this.loadingAttempts && this.attempts.length > 0 && filteredAttempts.length === 0
          ? html`<p>No attempts match this filter.</p>` : nothing}
        <div class="english-practice-attempt-list">
          ${filteredAttempts.map(attempt => {
            const score = this.feedbackScore(attempt.feedback)
            const strength = attempt.feedback.strengths[0] ?? 'Keep developing your response.'
            const nextStep = attempt.feedback.nextChallenge ??
              attempt.feedback.areasToImprove[0] ?? 'Review the feedback and try one more improvement.'
            return html`
              <article class="english-practice-attempt">
                <div class="english-practice-attempt-score" aria-label=${score === undefined ? 'Score unavailable' : `Score ${score} out of 100`}>
                  <strong>${score ?? '—'}</strong>${score === undefined ? nothing : html`<small>/100</small>`}
                </div>
                <div class="english-practice-attempt-main">
                  <div class="english-practice-attempt-meta">
                    <span class="english-practice-attempt-chip">${attempt.practiceType === 'paragraph' ? 'Paragraph practice' : 'Essay practice'}</span>
                    ${attempt.grade === undefined ? nothing : html`<span class="english-practice-attempt-chip">Grade ${attempt.grade}</span>`}
                    <span class="english-practice-attempt-chip">${this.attemptWordCount(attempt)} words</span>
                    <time datetime=${attempt.createdAt}>${new Date(attempt.createdAt).toLocaleString()}</time>
                  </div>
                  <h3>${attempt.prompt}</h3>
                  <div class="english-practice-attempt-insights">
                    <div class="strength"><span>✧ Strength</span><p>${strength}</p></div>
                    <div class="next-step"><span>♧ Next step</span><p>${nextStep}</p></div>
                  </div>
                </div>
                <button type="button" class="english-practice-review-button" @click=${() => this.onReview(attempt)}>
                  Review feedback <span aria-hidden="true">›</span>
                </button>
              </article>
            `
          })}
        </div>
      </section>
    `
  }

  private renderDrafts () {
    return html`
      <section class="english-practice-history" aria-labelledby="english-drafts-heading">
        <div class="english-practice-history-heading">
          <div><span class="english-practice-label">English learning drafts</span><h2 id="english-drafts-heading">Saved drafts</h2><p>Continue a paragraph or essay whenever you are ready.</p></div>
          <button type="button" @click=${this.onBack}>Back to practice</button>
        </div>
        ${this.loadingDrafts ? html`<p role="status">Loading your saved drafts…</p>` : nothing}
        ${!this.loadingDrafts && this.drafts.length === 0 ? html`<p>You do not have any saved drafts yet.</p>` : nothing}
        <div class="english-practice-attempt-list">
          ${this.drafts.map(draft => html`
            <article class="english-practice-attempt english-practice-draft">
              <div class="english-practice-attempt-main">
                <div class="english-practice-attempt-meta">
                  <span class="english-practice-attempt-chip">${draft.practiceType === 'paragraph' ? 'Paragraph draft' : 'Essay draft'}</span>
                  <span class="english-practice-attempt-chip">${this.draftWordCount(draft)} words</span>
                  <time datetime=${draft.updatedAt}>${new Date(draft.updatedAt).toLocaleString()}</time>
                </div>
                <h3>${draft.prompt ?? this.promptForDraft(draft)}</h3>
              </div>
              <button type="button" class="english-practice-review-button" @click=${() => this.onContinue(draft)}>
                Continue <span aria-hidden="true">›</span>
              </button>
            </article>
          `)}
        </div>
      </section>
    `
  }
}
