import { html, nothing } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import styles from './FinalScreen.styles.css'
import { questionairePredicates } from '../../../service/predicates'
import { formatReviewAnswerLines } from '../../../service/answerFormatting'
import { readQuestionCorrectAnswers, readQuestionValue } from '../../../service/questionAccessors'
import type { QuestionaireQuestionSummary } from '../../../service/questionQueries'
import type { QuestionaireQuestionScore } from '../../../service/questionScoring'

@customElement('questionaire-pane-take-final-screen')
export default class QuestionairePaneTakeFinalScreen extends WebComponent {
  static styles = styles

  @property({ type: Number, attribute: 'total-questions' })
  accessor totalQuestions = 0

  @property({ type: Number, attribute: 'answered-questions' })
  accessor answeredQuestions = 0

  @property({ type: Number, attribute: 'available-points' })
  accessor availablePoints = 0

  @property({ type: Number, attribute: 'earned-points' })
  accessor earnedPoints = 0

  @property({ type: Boolean, attribute: 'is-survey' })
  accessor isSurvey = false

  @property({ attribute: false })
  accessor store: LiveStore | null = null

  @property({ attribute: false })
  accessor questionnaireTitle = 'Quiz'

  @property({ attribute: false })
  accessor questionSummaries: QuestionaireQuestionSummary[] = []

  @property({ attribute: false })
  accessor questionScores: QuestionaireQuestionScore[] = []

  @property({ attribute: false })
  accessor answers: Record<string, string | string[] | null> = {}

  @property({ attribute: false })
  accessor shareStatus: 'idle' | 'saving' | 'saved' | 'sharing' | 'shared' | 'error' = 'idle'

  @property({ attribute: false })
  accessor shareError = ''

  @property({ attribute: false })
  accessor resultStatus: 'idle' | 'saving' | 'saved' | 'sharing' | 'shared' | 'error' = 'idle'

  @property({ type: Boolean, attribute: 'results-saved' })
  accessor resultsSaved = false

  @state()
  private accessor visibleExplanations = new Set<string>()

  @state()
  private accessor activeReviewIndex = 0

  private getCorrectAnswers (question: NamedNode, score: QuestionaireQuestionScore): string[] {
    return this.store ? readQuestionCorrectAnswers(this.store, question, score.questionTypeUri) : []
  }

  private toggleExplanation (questionUri: string) {
    const visible = new Set(this.visibleExplanations)
    if (visible.has(questionUri)) {
      visible.delete(questionUri)
    } else {
      visible.add(questionUri)
    }
    this.visibleExplanations = visible
  }

  private needsReview (score: QuestionaireQuestionScore): boolean {
    const alwaysReviewShortAnswer = score.questionTypeUri === questionairePredicates.question.questionType.shortAnswer.value
    return alwaysReviewShortAnswer || !score.correct || Boolean(score.evaluation?.needsReview) || (
      score.evaluation?.method === 'sidecar' &&
      score.evaluation.score < score.evaluation.maxScore
    )
  }

  private getReviewScores (): QuestionaireQuestionScore[] {
    if (this.questionSummaries.length === 0) return this.questionScores.filter(score => this.needsReview(score))
    const scoresByUri = new Map(this.questionScores.map(score => [score.questionUri, score]))
    return this.questionSummaries
      .map(summary => scoresByUri.get(summary.question.uri))
      .filter((score): score is QuestionaireQuestionScore => Boolean(score))
      .filter(score => this.needsReview(score))
  }

  private getAllScores (): QuestionaireQuestionScore[] {
    if (this.questionSummaries.length === 0) return this.questionScores
    const scoresByUri = new Map(this.questionScores.map(score => [score.questionUri, score]))
    return this.questionSummaries
      .map(summary => scoresByUri.get(summary.question.uri))
      .filter((score): score is QuestionaireQuestionScore => Boolean(score))
  }

  private get percentage (): number {
    const availablePoints = this.availablePoints || this.questionScores.reduce((total, score) => total + score.availablePoints, 0)
    const earnedPoints = this.availablePoints ? this.earnedPoints : this.questionScores.reduce((total, score) => total + score.earnedPoints, 0)
    return availablePoints > 0 ? Math.round((earnedPoints / availablePoints) * 100) : 0
  }

  private renderAnswerLines (answers: string[]) {
    return html`
      <ul class="questionaire-pane-take-final-screen-answer-lines">
        ${answers.map(answer => html`<li>${answer}</li>`)}
      </ul>
    `
  }

  private renderFeedbackAnswerLines (
    answer: string | string[] | null,
    score: QuestionaireQuestionScore,
    summary?: QuestionaireQuestionSummary,
    correctAnswers: string[] = []
  ) {
    const lines = formatReviewAnswerLines(answer, score.questionTypeUri)
    const feedbackTypes = [
      questionairePredicates.question.questionType.selection.value,
      questionairePredicates.question.questionType.match.value,
      questionairePredicates.question.questionType.ordering.value
    ]
    if (!summary || !feedbackTypes.includes(score.questionTypeUri)) return this.renderAnswerLines(lines)

    const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase()
    const expected = score.questionTypeUri === questionairePredicates.question.questionType.selection.value
      ? new Set(summary.correctOptions.map(normalize))
      : score.questionTypeUri === questionairePredicates.question.questionType.match.value
        ? new Set(correctAnswers.map(value => normalize(value).replace(' → ', '|||')))
        : null

    return html`
      <ul class="questionaire-pane-take-final-screen-answer-lines">
        ${lines.map((line, index) => {
          const raw = Array.isArray(answer) ? answer[index] ?? '' : line
          const isCorrect = score.questionTypeUri === questionairePredicates.question.questionType.ordering.value
            ? normalize(raw) === normalize(summary.items?.[index] ?? '')
            : score.questionTypeUri === questionairePredicates.question.questionType.match.value
              ? expected?.has(normalize(raw).replace(' → ', '|||')) === true
              : expected?.has(normalize(raw)) === true
          return html`<li class=${isCorrect ? 'is-correct' : 'is-incorrect'} aria-label=${`${line}: ${isCorrect ? 'correct' : 'incorrect'}`}>${line}</li>`
        })}
      </ul>
    `
  }

  private renderReviewDeck () {
    const reviewScores = this.getReviewScores()
    const allScores = this.getAllScores()
    const currentIndex = Math.min(this.activeReviewIndex, reviewScores.length - 1)
    const score = reviewScores[currentIndex]
    const summary = this.questionSummaries.find(item => item.question.uri === score.questionUri)
    const correctAnswers = summary ? this.getCorrectAnswers(summary.question, score) : []
    const explanation = summary && this.store
      ? readQuestionValue(this.store, summary.question, 'explanation').trim()
      : ''
    const percentage = this.percentage
    const reviewCount = allScores.filter(item => this.needsReview(item)).length
    const correctCount = allScores.length - reviewCount
    const reviewIndexByUri = new Map(reviewScores.map((item, index) => [item.questionUri, index]))
    const currentNeedsReview = this.needsReview(score)
    const typeLabels = new Map<string, string>([
      [questionairePredicates.question.questionType.multipleChoice.value, 'Multiple choice'],
      [questionairePredicates.question.questionType.selection.value, 'Select all that apply'],
      [questionairePredicates.question.questionType.trueFalse.value, 'True or false'],
      [questionairePredicates.question.questionType.fillInBlank.value, 'Fill in the blank'],
      [questionairePredicates.question.questionType.shortAnswer.value, 'Short answer'],
      [questionairePredicates.question.questionType.ordering.value, 'Ordering'],
      [questionairePredicates.question.questionType.match.value, 'Matching'],
      [questionairePredicates.question.questionType.confidence.value, 'Confidence']
    ])
    const questionTypeLabel = typeLabels.get(score.questionTypeUri) ?? 'Question'
    return html`
      <section class="questionaire-pane-take-final-screen questionaire-pane-take-final-screen--review">
        <header class="questionaire-pane-take-final-screen-topbar">
          <div class="questionaire-pane-take-final-screen-brand">
            <span class="questionaire-pane-take-final-screen-brand-mark" aria-hidden="true">✦</span>
            <span>
              <strong>${this.questionnaireTitle || 'Quiz'}</strong>
              <small>Quiz review</small>
            </span>
          </div>
          <div class="questionaire-pane-take-final-screen-top-score">
            <span>Your score</span>
            <strong>${this.earnedPoints} / ${this.availablePoints}</strong>
          </div>
        </header>

        <div class="questionaire-pane-take-final-screen-review-layout">
          <aside class="questionaire-pane-take-final-screen-sidebar" aria-label="Quiz summary">
            <p class="questionaire-pane-take-final-screen-sidebar-kicker">Quiz complete</p>
            <div
              class="questionaire-pane-take-final-screen-score-ring"
              style="--score-angle: ${percentage * 3.6}deg"
              role="img"
              aria-label="${percentage}% correct"
            >
              <span><strong>${percentage}%</strong><small>correct</small></span>
            </div>
            <h1>${percentage === 100 ? 'Excellent work!' : 'Good first try!'}</h1>
            <p class="questionaire-pane-take-final-screen-sidebar-copy">
              Go through the cards one at a time and learn from every answer.
            </p>

            <div class="questionaire-pane-take-final-screen-stats" aria-label="Quiz results">
              <div><strong>${correctCount}</strong><span>Correct</span></div>
              <div><strong>${reviewCount}</strong><span>Review</span></div>
              <div><strong>${this.answeredQuestions}</strong><span>Answered</span></div>
            </div>

            <div class="questionaire-pane-take-final-screen-deck">
              <p>Review deck</p>
              <nav aria-label="Choose a question to review">
                ${allScores.map((item, index) => html`
                  <button
                    type="button"
                    class="questionaire-pane-take-final-screen-deck-item ${this.needsReview(item) ? 'is-review' : 'is-correct'}"
                    aria-label="Question ${index + 1}, ${this.needsReview(item) ? 'needs review' : 'correct'}"
                    aria-current=${reviewIndexByUri.get(item.questionUri) === currentIndex ? 'step' : nothing}
                    ?disabled=${!this.needsReview(item)}
                    @click=${() => {
                      const reviewIndex = reviewIndexByUri.get(item.questionUri)
                      if (reviewIndex !== undefined) this.activeReviewIndex = reviewIndex
                    }}
                  >${index + 1}</button>
                `)}
              </nav>
            </div>

            <button
              type="button"
              class="questionaire-pane-take-final-screen-retry"
              ?disabled=${this.resultStatus === 'saving' || this.resultStatus === 'sharing'}
              @click=${() => this.dispatchEvent(new CustomEvent('questionaire-take-retry', { bubbles: true, composed: true }))}
            >↻ <span>Try the quiz again</span></button>

            <section class="questionaire-pane-take-final-screen-result-actions" aria-label="Save or share results">
              <p>${this.resultsSaved
                ? 'Your result is saved privately.'
                : this.resultStatus === 'saving'
                  ? 'Saving your result privately…'
                  : 'Save your result privately or share it with the creator.'}</p>
              <div class="questionaire-pane-take-final-screen-result-buttons">
                <button
                  type="button"
                  class="questionaire-pane-take-final-screen-private"
                  ?disabled=${this.resultStatus === 'saving' || this.resultStatus === 'sharing' || this.resultsSaved}
                  @click=${() => this.dispatchEvent(new CustomEvent('questionaire-take-save-results', { bubbles: true, composed: true }))}
                >${this.resultStatus === 'saving' ? 'Saving…' : this.resultsSaved ? 'Results saved' : this.resultStatus === 'error' ? 'Retry save' : 'Save results'}</button>
                <button
                  type="button"
                  class="questionaire-pane-take-final-screen-share-button"
                  ?disabled=${this.resultStatus === 'saving' || this.resultStatus === 'sharing' || this.resultStatus === 'shared'}
                  @click=${() => this.dispatchEvent(new CustomEvent('questionaire-take-share-results', { bubbles: true, composed: true }))}
                >${this.resultStatus === 'sharing' ? 'Sharing…' : this.resultStatus === 'shared' ? 'Results shared' : 'Share results'}</button>
              </div>
              ${this.shareError ? html`<p role="alert" class="questionaire-pane-take-final-screen-share-error">${this.shareError}</p>` : nothing}
              ${this.resultStatus === 'saved' ? html`<p role="status" class="questionaire-pane-take-final-screen-share-success">Your result is available to you.</p>` : nothing}
              ${this.resultStatus === 'shared' ? html`<p role="status" class="questionaire-pane-take-final-screen-share-success">The creator can now read your results.</p>` : nothing}
              <button
                type="button"
                class="questionaire-pane-take-final-screen-exit"
                ?disabled=${this.resultStatus === 'saving' || this.resultStatus === 'sharing'}
                @click=${() => this.dispatchEvent(new CustomEvent('questionaire-take-cancel', { bubbles: true, composed: true }))}
              >Exit review</button>
            </section>
          </aside>

          <div class="questionaire-pane-take-final-screen-review-main" role="region" aria-label="Question review">
            <div class="questionaire-pane-take-final-screen-progress">
              <div>
                <span class="questionaire-pane-take-final-screen-progress-label">${currentNeedsReview ? 'Review this' : 'Correct answer'}</span>
                <span class="questionaire-pane-take-final-screen-progress-count">Card ${currentIndex + 1} of ${reviewScores.length}</span>
              </div>
              <div class="questionaire-pane-take-final-screen-progress-track" aria-hidden="true">
                <span style="width: ${((currentIndex + 1) / reviewScores.length) * 100}%"></span>
              </div>
            </div>

            <article class="questionaire-pane-take-final-screen-review-card">
              <span class="questionaire-pane-take-final-screen-question-type">${questionTypeLabel}</span>
              <h2>${summary?.title || 'Question'}</h2>
              <div class="questionaire-pane-take-final-screen-answer-comparison">
                <div>
                  <span>Your answer</span>
                  ${this.renderFeedbackAnswerLines(this.answers[score.questionUri] ?? null, score, summary, correctAnswers)}
                </div>
                <div class="questionaire-pane-take-final-screen-correct-answer">
                  <span>Correct answer</span>
                    ${this.renderAnswerLines(correctAnswers.length ? correctAnswers : ['See the question instructions.'])}
                </div>
              </div>
              ${score.evaluation?.feedback
                ? html`<p class="questionaire-pane-take-final-screen-feedback"><strong>Grading feedback</strong>${score.evaluation.feedback}</p>`
                : nothing}
              ${score.evaluation?.method === 'sidecar'
                ? html`<p class="questionaire-pane-take-final-screen-confidence">
                    ${score.evaluation.needsReview ? 'Needs review · ' : ''}
                    AI score ${score.evaluation.score} of ${score.evaluation.maxScore}
                  </p>`
                : nothing}
              ${explanation
                ? html`
                    <section class="questionaire-pane-take-final-screen-why">
                      <span class="questionaire-pane-take-final-screen-why-icon" aria-hidden="true">✧</span>
                      <div>
                        <strong>Why this matters</strong>
                        <p>${explanation}</p>
                      </div>
                    </section>
                  `
                : nothing}
            </article>

            <div class="questionaire-pane-take-final-screen-review-navigation">
              <button
                type="button"
                ?disabled=${currentIndex === 0}
                @click=${() => { this.activeReviewIndex = Math.max(0, currentIndex - 1) }}
              >← <span>Previous card</span></button>
              <span>${currentIndex + 1} / ${reviewScores.length}</span>
              <button
                type="button"
                ?disabled=${currentIndex >= reviewScores.length - 1}
                @click=${() => { this.activeReviewIndex = Math.min(reviewScores.length - 1, currentIndex + 1) }}
              ><span>Next card</span> →</button>
            </div>
          </div>
        </div>
      </section>
    `
  }

  render() {
    if (!this.isSurvey && this.getReviewScores().length > 0) {
      return this.renderReviewDeck()
    }

    const percentage = this.percentage
    const missed = this.questionScores.filter((score) =>
      !score.correct || Boolean(score.evaluation?.needsReview) || (
        score.evaluation?.method === 'sidecar' &&
        score.evaluation.score < score.evaluation.maxScore
      )
    )

    return html`
      <section class="questionaire-pane-take-final-screen">
        <div class="questionaire-pane-take-final-screen-card">
          <div class="questionaire-pane-take-final-screen-success-icon" aria-hidden="true">✓</div>
          <p class="questionaire-pane-take-final-screen-kicker">Response complete</p>
          <h2>Nice work—you finished.</h2>
          ${this.isSurvey
            ? html`<p class="questionaire-pane-take-final-screen-score">Your responses have been recorded.</p>`
            : html`
                <p class="questionaire-pane-take-final-screen-score">${percentage}%</p>
                <p class="questionaire-pane-take-final-screen-score-detail">${this.earnedPoints} of ${this.availablePoints} automatically graded points</p>
                <p class="questionaire-pane-take-final-screen-score-note">${missed.length ? `${missed.length} question${missed.length === 1 ? '' : 's'} to review.` : 'All automatically graded answers are correct.'}</p>
              `}
          <p class="questionaire-pane-take-final-screen-summary">
            ${this.answeredQuestions} of ${this.totalQuestions} questions answered.
          </p>
          ${!this.isSurvey && missed.length
            ? html`
                <section class="questionaire-pane-take-final-screen-review" aria-labelledby="review-heading">
                  <h3 id="review-heading">Review your answers</h3>
                  ${missed.map((score) => {
                    const summary = this.questionSummaries.find((item) => item.question.uri === score.questionUri)
                    const correctAnswers = summary ? this.getCorrectAnswers(summary.question, score) : []
                    const explanation = summary && this.store
                      ? readQuestionValue(this.store, summary.question, 'explanation').trim()
                      : ''
                    const explanationVisible = this.visibleExplanations.has(score.questionUri)
                    const explanationId = `questionaire-pane-take-final-screen-explanation-${encodeURIComponent(score.questionUri)}`
                    return html`
                      <article class="questionaire-pane-take-final-screen-review-item">
                        <div class="questionaire-pane-take-final-screen-review-heading">
                          <span class="questionaire-pane-take-final-screen-review-status">Review</span>
                          <strong>${summary?.title || 'Question'}</strong>
                        </div>
                        <p><span>Your answer:</span></p>
                        ${this.renderFeedbackAnswerLines(this.answers[score.questionUri] ?? null, score, summary, correctAnswers)}
                        ${score.evaluation?.feedback
                          ? html`<p class="questionaire-pane-take-final-screen-feedback"><span>Grading feedback:</span> ${score.evaluation.feedback}</p>`
                          : nothing}
                        ${score.evaluation?.method === 'sidecar'
                          ? html`<p class="questionaire-pane-take-final-screen-confidence">
                              ${score.evaluation.needsReview ? 'Needs review: ' : ''}
                              AI score ${score.evaluation.score} of ${score.evaluation.maxScore}
                            </p>`
                          : nothing}
                        <p class="questionaire-pane-take-final-screen-correct-answer"><span>Correct answer:</span></p>
                        ${this.renderAnswerLines(correctAnswers.length ? correctAnswers : ['See the question instructions.'])}
                        ${explanation
                          ? html`
                              <button
                                type="button"
                                class="questionaire-pane-take-final-screen-explanation-button"
                                aria-expanded=${String(explanationVisible)}
                                aria-controls=${explanationId}
                                @click=${() => this.toggleExplanation(score.questionUri)}
                              >
                                ${explanationVisible ? 'Hide details' : 'More details'}
                              </button>
                              ${explanationVisible
                                ? html`<p id=${explanationId} class="questionaire-pane-take-final-screen-explanation">${explanation}</p>`
                                : nothing}
                            `
                          : nothing}
                      </article>
                    `
                  })}
                </section>
              `
            : nothing}
          <section class="questionaire-pane-take-final-screen-share">
            <div>
              <h3>${this.resultsSaved ? 'Your result is saved privately' : this.resultStatus === 'saving' ? 'Saving your result privately' : 'Your result will be saved privately'}</h3>
              <p>Share it to also give the questionnaire creator read access.</p>
            </div>
            <div class="questionaire-pane-take-final-screen-share-actions">
              <button type="button" class="questionaire-pane-take-final-screen-private" ?disabled=${this.resultStatus === 'saving' || this.resultStatus === 'sharing' || this.resultsSaved} @click=${() => this.dispatchEvent(new CustomEvent('questionaire-take-save-results', { bubbles: true, composed: true }))}>${this.resultStatus === 'saving' ? 'Saving…' : this.resultsSaved ? 'Results saved' : this.resultStatus === 'error' ? 'Retry save' : 'Save results'}</button>
              <button type="button" class="questionaire-pane-take-final-screen-share-button" ?disabled=${this.resultStatus === 'saving' || this.resultStatus === 'sharing' || this.resultStatus === 'shared'} @click=${() => this.dispatchEvent(new CustomEvent('questionaire-take-share-results', { bubbles: true, composed: true }))}>${this.resultStatus === 'sharing' ? 'Sharing…' : this.resultStatus === 'shared' ? 'Results shared' : 'Share results'}</button>
              <button type="button" class="questionaire-pane-take-final-screen-restart" ?disabled=${this.resultStatus === 'saving' || this.resultStatus === 'sharing'} @click=${() => this.dispatchEvent(new CustomEvent('questionaire-take-cancel', { bubbles: true, composed: true }))}>Cancel / Exit</button>
            </div>
            ${this.shareError ? html`<p role="alert" class="questionaire-pane-take-final-screen-share-error">${this.shareError}</p>` : nothing}
            ${this.resultStatus === 'saved' ? html`<p role="status" class="questionaire-pane-take-final-screen-share-success">Your result is saved privately and available to you.</p>` : nothing}
            ${this.resultStatus === 'shared' ? html`<p role="status" class="questionaire-pane-take-final-screen-share-success">The creator can now read your results.</p>` : nothing}
          </section>
        </div>
      </section>
    `
  }
}
