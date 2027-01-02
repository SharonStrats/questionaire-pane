import { html, LitElement, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { keyed } from 'lit/directives/keyed.js'
import styles from './TimesTablesRound.styles.css'
import { recordAttempt, selectRetryFacts, type MultiplicationFact, type TimesTablesAttempt } from './timesTables'

import 'solid-ui/components/button'

@customElement('questionaire-times-tables-round')
export default class TimesTablesRound extends LitElement {
  static styles = styles

  @property({ attribute: false })
  accessor tables: readonly number[] = []

  @property({ attribute: false })
  accessor questions: readonly MultiplicationFact[] = []

  @property({ type: Boolean })
  accessor replay = false

  @state()
  private accessor index = 0

  @state()
  private accessor phase: 'initial' | 'retry' | 'complete' = 'initial'

  @state()
  private accessor correction: TimesTablesAttempt | undefined

  private startedAt: number | undefined
  private initialAttempts: TimesTablesAttempt[] = []
  private retryAttempts: TimesTablesAttempt[] = []
  private retries: MultiplicationFact[] = []

  private get currentQuestions (): readonly MultiplicationFact[] {
    return this.phase === 'initial' ? this.questions : this.retries
  }

  private submit (event: SubmitEvent): void {
    event.preventDefault()
    const fact = this.currentQuestions[this.index]
    const answer = this.renderRoot.querySelector<HTMLInputElement>('#answer')?.valueAsNumber
    if (this.startedAt === undefined || !fact || answer === undefined || !Number.isInteger(answer)) return

    const attempt = recordAttempt(fact, answer, performance.now() - this.startedAt)
    this.startedAt = undefined
    const attempts = this.phase === 'retry' ? this.retryAttempts : this.initialAttempts
    attempts.push(attempt)
    this.dispatchEvent(new CustomEvent('times-tables-attempt', { detail: attempt }))
    if (attempt.correct) {
      this.advance()
    } else {
      this.correction = attempt
    }
  }

  private advance (): void {
    this.correction = undefined
    if (this.index + 1 < this.currentQuestions.length) {
      this.index += 1
      return
    }
    if (this.phase === 'initial') {
      this.retries = selectRetryFacts(this.initialAttempts)
      if (this.retries.length) {
        this.phase = 'retry'
        this.index = 0
        return
      }
    }
    this.phase = 'complete'
    this.dispatchEvent(new CustomEvent('times-tables-complete', {
      detail: {
        activityType: 'multiplication',
        score: this.initialAttempts.filter(attempt => attempt.correct).length,
        outOf: this.questions.length,
        perfect: this.retryAttempts.length === 0 &&
          this.initialAttempts.every(attempt => attempt.correct),
        elapsedMs: [...this.initialAttempts, ...this.retryAttempts].reduce((total, attempt) => total + attempt.elapsedMs, 0)
      }
    }))
  }

  protected updated (changed: PropertyValues): void {
    if (changed.has('phase') || changed.has('index') || changed.has('questions')) {
      const input = this.renderRoot.querySelector<HTMLInputElement>('#answer')
      if (input) {
        input.focus()
        this.startedAt = performance.now()
      } else {
        this.renderRoot.querySelector<HTMLElement>('#complete')?.focus()
      }
    } else if (this.correction && changed.has('correction')) {
      this.renderRoot.querySelector<HTMLElement>('.correction')?.focus()
    }
  }

  render () {
    const fact = this.currentQuestions[this.index]
    const isRetry = this.phase === 'retry'
    return html`
      <header>
        <div>
          <h1>Times tables</h1>
          <p>${this.replay ? 'Saved practice · Tables:' : 'Selected tables:'} ${this.tables.join(', ')}</p>
        </div>
        <solid-ui-button variant="secondary" @click=${() => this.dispatchEvent(new Event('times-tables-back'))}>
          Back to settings
        </solid-ui-button>
      </header>
      ${this.phase === 'complete' ? html`
        <section class="completion" aria-labelledby="complete">
          <h2 id="complete" tabindex="-1">Practice complete</h2>
          <p>${this.initialAttempts.filter(attempt => attempt.correct).length} of ${this.questions.length} correct in the first round.</p>
          ${this.retryAttempts.length ? html`
            <p>${this.retryAttempts.filter(attempt => attempt.correct).length} of ${this.retryAttempts.length} correct in the retry.</p>
          ` : nothing}
        </section>
      ` : fact ? keyed(`${this.phase}-${this.index}`, html`
        <section aria-labelledby="progress">
          <h2 id="progress">${isRetry ? 'Retry' : 'Question'} ${this.index + 1} of ${this.currentQuestions.length}</h2>
          <progress aria-labelledby="progress" .max=${this.currentQuestions.length} .value=${this.index + 1}></progress>
          <p id="prompt" class="prompt">${fact.table} × ${fact.multiplier}</p>
          <form @submit=${this.submit}>
            <label for="answer">Your answer</label>
            <input id="answer" type="number" inputmode="numeric" step="1" required
              aria-describedby="progress prompt" ?readonly=${Boolean(this.correction)}>
            ${this.correction ? html`
              <p class="correction" tabindex="-1">Not quite. The correct answer is <strong>${fact.product}</strong>.</p>
              <solid-ui-button variant="primary" @click=${this.advance}>Continue</solid-ui-button>
            ` : html`
              <solid-ui-button type="submit" variant="primary">Next question</solid-ui-button>
            `}
          </form>
        </section>
      `) : nothing}
    `
  }
}
