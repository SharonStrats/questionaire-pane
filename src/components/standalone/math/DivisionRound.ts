import { html, LitElement, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { keyed } from 'lit/directives/keyed.js'
import styles from './DivisionRound.styles.css'
import { recordDivisionAttempt, selectRetryDivisionProblems, type DivisionAttempt, type DivisionProblem } from './division'
import 'solid-ui/components/button'

@customElement('questionaire-division-round')
export default class DivisionRound extends LitElement {
  static styles = styles
  @property({ attribute: false }) accessor questions: readonly DivisionProblem[] = []
  @property({ type: Boolean }) accessor replay = false
  @state() private accessor index = 0
  @state() private accessor phase: 'initial' | 'retry' | 'complete' = 'initial'
  @state() private accessor correction: DivisionAttempt | undefined
  private startedAt: number | undefined
  private initialAttempts: DivisionAttempt[] = []
  private retryAttempts: DivisionAttempt[] = []
  private retries: DivisionProblem[] = []
  private get currentQuestions () { return this.phase === 'initial' ? this.questions : this.retries }

  private submit (event: SubmitEvent): void {
    event.preventDefault()
    const problem = this.currentQuestions[this.index]
    const quotient = this.renderRoot.querySelector<HTMLInputElement>('#quotient')?.valueAsNumber
    const remainder = this.renderRoot.querySelector<HTMLInputElement>('#remainder')?.valueAsNumber
    if (!problem || this.startedAt === undefined || typeof quotient !== 'number' || typeof remainder !== 'number' ||
      !Number.isInteger(quotient) || !Number.isInteger(remainder)) return
    const attempt = recordDivisionAttempt(problem, quotient, remainder, performance.now() - this.startedAt)
    this.startedAt = undefined
    ;(this.phase === 'retry' ? this.retryAttempts : this.initialAttempts).push(attempt)
    this.dispatchEvent(new CustomEvent('division-attempt', { detail: attempt }))
    if (attempt.correct) this.advance()
    else this.correction = attempt
  }

  private advance (): void {
    this.correction = undefined
    if (this.index + 1 < this.currentQuestions.length) { this.index += 1; return }
    if (this.phase === 'initial') {
      this.retries = selectRetryDivisionProblems(this.initialAttempts)
      if (this.retries.length) { this.phase = 'retry'; this.index = 0; return }
    }
    this.phase = 'complete'
    this.dispatchEvent(new CustomEvent('division-complete', {
      detail: {
        activityType: 'long-division',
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
      const input = this.renderRoot.querySelector<HTMLInputElement>('#quotient')
      if (input) { input.focus(); this.startedAt = performance.now() }
      else this.renderRoot.querySelector<HTMLElement>('#complete')?.focus()
    }
  }

  render () {
    const problem = this.currentQuestions[this.index]
    return html`<header><div><h1>Long division</h1><p>${this.replay ? 'Saved practice' : 'Practice online'}</p></div>
      <solid-ui-button variant="secondary" @click=${() => this.dispatchEvent(new Event('division-back'))}>Back to settings</solid-ui-button></header>
      ${this.phase === 'complete' ? html`<section class="completion"><h2 id="complete" tabindex="-1">Practice complete</h2><p>${this.initialAttempts.filter(attempt => attempt.correct).length} of ${this.questions.length} correct in the first round.</p></section>`
        : problem ? keyed(problem.id, html`<section><h2 id="progress">${this.phase === 'retry' ? 'Retry' : 'Question'} ${this.index + 1} of ${this.currentQuestions.length}</h2>
          <progress aria-labelledby="progress" max=${this.currentQuestions.length} value=${this.index + 1}></progress>
          <div class="problem" aria-label="${problem.dividend} divided by ${problem.divisor}">
            <div class="long-division" aria-hidden="true">
              <span class="quotient"></span>
              <span class="divisor">${problem.divisor}</span>
              <span class="dividend">${problem.dividend}</span>
            </div>
          </div>
          <form @submit=${this.submit}>
            <div class="answers"><label for="quotient">Quotient<input id="quotient" type="number" step="1" required ?readonly=${Boolean(this.correction)}></label>
            <label for="remainder">Remainder<input id="remainder" type="number" min="0" step="1" required ?readonly=${Boolean(this.correction)}></label></div>
            ${this.correction ? html`<p class="correction">Not quite. The answer is ${problem.quotient} remainder ${problem.remainder}.</p><solid-ui-button variant="primary" @click=${this.advance}>Continue</solid-ui-button>`
              : html`<solid-ui-button type="submit" variant="primary">Next question</solid-ui-button>`}
          </form></section>`) : nothing}`
  }
}
