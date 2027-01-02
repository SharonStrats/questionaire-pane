import { html, LitElement, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { keyed } from 'lit/directives/keyed.js'
import styles from './FractionsRound.styles.css'
import {
  fractionRequiresMixedNumber, mixedFractionAnswerIsCorrect, recordFractionAttempt,
  type FractionAttempt, type FractionExample
} from './fractions'
import 'solid-ui/components/button'
import '~icons/lucide/chevron-right'
import '~icons/lucide/lightbulb'

@customElement('questionaire-fractions-round')
export default class FractionsRound extends LitElement {
  static styles = styles
  @property({ attribute: false }) accessor questions: readonly FractionExample[] = []
  @state() private accessor index = 0
  @state() private accessor correction: FractionAttempt | undefined
  @state() private accessor complete = false
  @state() private accessor showExample = false
  @state() private accessor step: 'simple' | 'mixed' = 'simple'
  private startedAt: number | undefined
  private attempts: FractionAttempt[] = []
  private earnedPoints = 0

  private submit (event: SubmitEvent): void {
    event.preventDefault()
    const example = this.questions[this.index]
    if (!example || this.startedAt === undefined) return
    const read = (id: string) => this.renderRoot.querySelector<HTMLInputElement>(`#${id}`)?.valueAsNumber
    const numerator = read(this.step === 'simple' ? 'numerator' : 'mixed-numerator')
    const denominator = read(this.step === 'simple' ? 'denominator' : 'mixed-denominator')
    const whole = this.step === 'mixed' ? read('whole') : undefined
    if (numerator === undefined || denominator === undefined ||
      !Number.isFinite(numerator) || !Number.isFinite(denominator) ||
      (whole !== undefined && !Number.isFinite(whole))) return
    const correct = this.step === 'simple'
      ? recordFractionAttempt(example, numerator, denominator, performance.now() - this.startedAt)
      : {
          example,
          numerator,
          denominator,
          correct: mixedFractionAnswerIsCorrect(example, whole!, numerator, denominator),
          elapsedMs: performance.now() - this.startedAt
        }
    this.startedAt = undefined
    this.attempts.push(correct)
    if (!correct.correct) {
      this.correction = correct
    } else {
      this.earnedPoints += 1
      if (this.step === 'simple' && fractionRequiresMixedNumber(example)) {
        this.step = 'mixed'
        this.correction = undefined
      } else {
        this.advance()
      }
    }
  }

  private advance (): void {
    this.correction = undefined
    this.showExample = false
    this.step = 'simple'
    if (this.index + 1 < this.questions.length) this.index += 1
    else {
      this.complete = true
      this.dispatchEvent(new CustomEvent('fractions-complete', {
        detail: {
          activityType: 'fractions',
          score: this.earnedPoints,
          outOf: this.questions.reduce((total, item) => total + (fractionRequiresMixedNumber(item) ? 2 : 1), 0)
        }
      }))
    }
  }

  protected updated (changed: PropertyValues): void {
    if (changed.has('index') || changed.has('questions') || changed.has('complete') || changed.has('step')) {
      const input = this.renderRoot.querySelector<HTMLInputElement>(
        this.step === 'mixed' ? '#whole' : '#numerator'
      )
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
          <section class="fraction-card">
            <div class="card-header">
              <h2>Card ${this.index + 1} of ${this.questions.length}</h2>
              <progress max=${this.questions.length} value=${this.index + 1} aria-label=${`Card ${this.index + 1} of ${this.questions.length}`}></progress>
            </div>
            <div class="fraction-question">
              <p>${this.step === 'mixed' ? 'Write the answer as a mixed number.' : 'What is the answer?'}</p>
              <div class="problem" aria-label=${`${example.left.numerator}/${example.left.denominator} ${example.operation === 'addition' ? 'plus' : 'minus'} ${example.right.numerator}/${example.right.denominator}`}>
                <span class="fraction"><strong>${example.left.numerator}</strong><span>${example.left.denominator}</span></span>
                <strong class="operator">${example.operation === 'addition' ? '+' : '−'}</strong>
                <span class="fraction"><strong>${example.right.numerator}</strong><span>${example.right.denominator}</span></span>
              </div>
            </div>
            <form @submit=${this.submit}>
              <label class="answer-label" for=${this.step === 'mixed' ? 'whole' : 'numerator'}>Your answer</label>
              ${this.step === 'mixed' ? html`
                <div class="mixed-answer">
                  <input id="whole" type="number" min="0" step="1" required aria-label="Mixed number whole part" ?readonly=${Boolean(this.correction)}>
                  <span aria-hidden="true">and</span>
                  <div class="answer">
                    <input id="mixed-numerator" type="number" min="0" step="1" required aria-label="Mixed number numerator" ?readonly=${Boolean(this.correction)}>
                    <input id="mixed-denominator" type="number" min="1" step="1" required aria-label="Mixed number denominator" ?readonly=${Boolean(this.correction)}>
                  </div>
                </div>
                <p class="answer-help">Enter the whole number and the proper fraction.</p>
              ` : html`
                <div class="answer">
                  <input id="numerator" type="number" step="1" required aria-label="Answer numerator" ?readonly=${Boolean(this.correction)}>
                  <input id="denominator" type="number" min="1" step="1" required aria-label="Answer denominator" ?readonly=${Boolean(this.correction)}>
                </div>
                <p class="answer-help">If your answer is a whole number, put it over 1. For example, write 2 as 2/1.</p>
              `}
              ${this.correction ? html`<p class="correction">Not quite. The correct answer is ${example.answer.numerator}/${example.answer.denominator}.</p>
                <solid-ui-button type="button" variant="primary" @click=${this.advance}>Next card <icon-lucide-chevron-right slot="icon" aria-hidden="true"></icon-lucide-chevron-right></solid-ui-button>`
                : html`<solid-ui-button type="submit" variant="primary">Next card <icon-lucide-chevron-right slot="icon" aria-hidden="true"></icon-lucide-chevron-right></solid-ui-button>`}
            </form>
            <div class="example-toggle">
              <button type="button" @click=${() => { this.showExample = !this.showExample }} aria-expanded=${String(this.showExample)}>
                <icon-lucide-lightbulb aria-hidden="true"></icon-lucide-lightbulb>
                <span>Learn with an example</span>
              </button>
              ${this.showExample ? html`<p>Find a common denominator, combine the numerators, then simplify the result.</p>` : nothing}
            </div>
          </section>
        `) : nothing}
    `
  }
}
