import { html, LitElement, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { keyed } from 'lit/directives/keyed.js'
import styles from './FractionsRound.styles.css'
import { recordFractionAttempt, type FractionAttempt, type FractionExample } from './fractions'
import 'solid-ui/components/button'

@customElement('questionaire-fractions-round')
export default class FractionsRound extends LitElement {
  static styles = styles
  @property({ attribute: false }) accessor questions: readonly FractionExample[] = []
  @state() private accessor index = 0
  @state() private accessor correction: FractionAttempt | undefined
  @state() private accessor complete = false
  private startedAt: number | undefined
  private attempts: FractionAttempt[] = []

  private submit (event: SubmitEvent): void {
    event.preventDefault()
    const example = this.questions[this.index]
    const numeratorValue = this.renderRoot.querySelector<HTMLInputElement>('#numerator')?.valueAsNumber
    const denominatorValue = this.renderRoot.querySelector<HTMLInputElement>('#denominator')?.valueAsNumber
    if (!example || numeratorValue === undefined || denominatorValue === undefined ||
      !Number.isFinite(numeratorValue) || !Number.isFinite(denominatorValue) || this.startedAt === undefined) return
    const numerator = numeratorValue
    const denominator = denominatorValue
    const attempt = recordFractionAttempt(example, numerator, denominator, performance.now() - this.startedAt)
    this.startedAt = undefined
    this.attempts.push(attempt)
    if (attempt.correct) this.advance()
    else this.correction = attempt
  }

  private advance (): void {
    this.correction = undefined
    if (this.index + 1 < this.questions.length) this.index += 1
    else {
      this.complete = true
      this.dispatchEvent(new CustomEvent('fractions-complete', {
        detail: { activityType: 'fractions', score: this.attempts.filter(item => item.correct).length, outOf: this.questions.length }
      }))
    }
  }

  protected updated (changed: PropertyValues): void {
    if (changed.has('index') || changed.has('questions') || changed.has('complete')) {
      const input = this.renderRoot.querySelector<HTMLInputElement>('#numerator')
      if (input) { input.focus(); this.startedAt = performance.now() }
      else this.renderRoot.querySelector<HTMLElement>('#complete')?.focus()
    }
  }

  render () {
    const example = this.questions[this.index]
    return html`
      <header><div><h1>Fractions</h1><p>Practice online</p></div>
        <solid-ui-button variant="secondary" @click=${() => this.dispatchEvent(new Event('fractions-back'))}>Back to settings</solid-ui-button>
      </header>
      ${this.complete ? html`<section><h2 id="complete" tabindex="-1">Practice complete</h2><p>You completed ${this.questions.length} questions.</p></section>`
        : example ? keyed(example.id, html`
          <section><h2>Question ${this.index + 1} of ${this.questions.length}</h2>
            <progress max=${this.questions.length} value=${this.index + 1}></progress>
            <p class="prompt">${example.left.numerator}/${example.left.denominator} ${example.operation === 'addition' ? '+' : '−'} ${example.right.numerator}/${example.right.denominator}</p>
            <form @submit=${this.submit}><label for="numerator">Your answer</label>
              <div class="answer"><input id="numerator" type="number" step="1" required aria-label="Answer numerator" ?readonly=${Boolean(this.correction)}>
                <input id="denominator" type="number" min="1" step="1" required aria-label="Answer denominator" ?readonly=${Boolean(this.correction)}></div>
              ${this.correction ? html`<p class="correction">Not quite. The correct answer is ${example.answer.numerator}/${example.answer.denominator}.</p>
                <solid-ui-button variant="primary" @click=${this.advance}>Continue</solid-ui-button>`
                : html`<solid-ui-button type="submit" variant="primary">Next question</solid-ui-button>`}
            </form>
          </section>
        `) : nothing}
    `
  }
}
