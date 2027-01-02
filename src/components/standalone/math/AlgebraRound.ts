import { html, LitElement, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import styles from './AlgebraRound.styles.css'
import { algebraAnswerIsCorrect, type AlgebraQuestion } from './algebra'
import 'solid-ui/components/button'

interface AlgebraAttempt {
  readonly question: AlgebraQuestion
  readonly answer: string
  readonly correct: boolean
}

@customElement('questionaire-algebra-round')
export default class AlgebraRound extends LitElement {
  static styles = styles

  @property({ attribute: false })
  accessor questions: readonly AlgebraQuestion[] = []

  @property({ type: Number })
  accessor taskStartedAt: number | undefined

  @state()
  private accessor index = 0

  @state()
  private accessor correction: AlgebraAttempt | undefined

  @state()
  private accessor complete = false

  private attempts: AlgebraAttempt[] = []

  private submit (event: SubmitEvent): void {
    event.preventDefault()
    const question = this.questions[this.index]
    const input = this.renderRoot.querySelector<HTMLInputElement>('#answer')
    if (!question || !input || !input.value.trim() || this.correction) return
    const attempt: AlgebraAttempt = {
      question,
      answer: input.value,
      correct: algebraAnswerIsCorrect(question, input.value)
    }
    this.attempts = [...this.attempts, attempt]
    if (!attempt.correct) {
      this.correction = attempt
      return
    }
    this.advance()
  }

  private advance (): void {
    this.correction = undefined
    if (this.index + 1 < this.questions.length) {
      this.index += 1
      return
    }
    this.complete = true
    const score = this.attempts.filter(attempt => attempt.correct).length
    const skillScores = this.attempts.reduce<Partial<Record<AlgebraQuestion['skill'], number>>>((scores, attempt) => {
      if (attempt.correct) scores[attempt.question.skill] = (scores[attempt.question.skill] ?? 0) + 1
      return scores
    }, {})
    this.dispatchEvent(new CustomEvent('algebra-complete', {
      detail: {
        activityType: 'algebra',
        score,
        outOf: this.questions.length,
        perfect: score === this.questions.length,
        skill: this.questions[0]?.skill,
        skillScores,
        ...(this.taskStartedAt === undefined ? {} : { elapsedMs: performance.now() - this.taskStartedAt })
      }
    }))
  }

  protected firstUpdated (): void {
    this.renderRoot.querySelector<HTMLInputElement>('#answer')?.focus()
  }

  protected updated (changed: PropertyValues): void {
    if (changed.has('index') || changed.has('questions')) {
      const input = this.renderRoot.querySelector<HTMLInputElement>('#answer')
      if (input) {
        input.value = ''
        input.focus()
      }
    }
    if (changed.has('complete') && this.complete) this.renderRoot.querySelector<HTMLElement>('#complete')?.focus()
    if (changed.has('correction') && this.correction) this.renderRoot.querySelector<HTMLElement>('.correction')?.focus()
  }

  render () {
    const question = this.questions[this.index]
    return html`
      <header>
        <div>
          <h1>Algebra mechanics</h1>
          <p>Question ${Math.min(this.index + 1, this.questions.length)} of ${this.questions.length}</p>
        </div>
        <solid-ui-button variant="secondary" @click=${() => this.dispatchEvent(new Event('algebra-back'))}>Back to settings</solid-ui-button>
      </header>
      ${this.complete ? html`
        <section class="completion" aria-labelledby="complete">
          <h2 id="complete" tabindex="-1">Practice complete</h2>
          <p>${this.attempts.filter(attempt => attempt.correct).length} of ${this.questions.length} correct.</p>
        </section>
      ` : question ? html`
        <section class="question-card" aria-labelledby="progress">
          <h2 id="progress">${question.skill.replace('-', ' ')}</h2>
          <progress max=${this.questions.length} value=${this.index + 1} aria-labelledby="progress"></progress>
          <p class="prompt">${question.prompt}</p>
          <form @submit=${this.submit}>
            ${question.skill === 'solve-equations' ? html`
              <div class="answer-row">
                <span aria-hidden="true">x =</span>
                <input id="answer" autocomplete="off" aria-describedby="progress prompt"
                  aria-label="Value of x" ?readonly=${Boolean(this.correction)}>
              </div>
            ` : html`
              <label for="answer">Your answer</label>
              <input id="answer" autocomplete="off" aria-describedby="progress prompt"
                ?readonly=${Boolean(this.correction)}>
            `}
            ${this.correction ? html`
              <p class="correction" tabindex="-1">Not quite. ${question.explanation} The answer is <strong>${question.skill === 'solve-equations' ? `x = ${question.answer}` : question.answer}</strong>.</p>
              <solid-ui-button variant="primary" @click=${this.advance}>Continue</solid-ui-button>
            ` : html`<solid-ui-button variant="primary" type="submit">Check answer</solid-ui-button>`}
          </form>
        </section>
      ` : nothing}
    `
  }
}
