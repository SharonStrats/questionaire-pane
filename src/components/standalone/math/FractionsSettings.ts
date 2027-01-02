import { html, LitElement } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import styles from './FractionsSettings.styles.css'
import type { FractionCategory, FractionOperation } from './fractions'
import 'solid-ui/components/button'
import 'solid-ui/components/combobox'

@customElement('questionaire-fractions-settings')
export default class FractionsSettings extends LitElement {
  static styles = styles
  @property({ type: String }) accessor operation: FractionOperation | 'both' = 'both'
  @property({ type: String }) accessor category: FractionCategory | 'all' = 'all'

  private changed (event: Event, name: 'operation' | 'category'): void {
    const value = (event.currentTarget as HTMLElement & { value?: string }).value
    if (name === 'operation') this.operation = (value || 'both') as FractionOperation | 'both'
    else this.category = (value || 'all') as FractionCategory | 'all'
    this.dispatchEvent(new CustomEvent('fractions-selection', {
      detail: { operation: this.operation, category: this.category }
    }))
  }

  render () {
    return html`
      <nav aria-label="Breadcrumb">
        <solid-ui-button variant="ghost" @click=${() => this.dispatchEvent(new Event('fractions-back'))}>Math</solid-ui-button>
        <span aria-hidden="true">/</span><span aria-current="page">Fractions</span>
      </nav>
      <h1 tabindex="-1">Fractions</h1>
      <fieldset>
        <legend>Practice settings</legend>
        <div class="selectors">
          <label>Operations
            <solid-ui-combobox aria-label="Operations" .value=${this.operation}
              @change=${(event: Event) => this.changed(event, 'operation')}>
              <solid-ui-combobox-option value="both">Addition and subtraction</solid-ui-combobox-option>
              <solid-ui-combobox-option value="addition">Addition</solid-ui-combobox-option>
              <solid-ui-combobox-option value="subtraction">Subtraction</solid-ui-combobox-option>
            </solid-ui-combobox>
          </label>
          <label>Denominators
            <solid-ui-combobox aria-label="Denominators" .value=${this.category}
              @change=${(event: Event) => this.changed(event, 'category')}>
              <solid-ui-combobox-option value="all">All denominators</solid-ui-combobox-option>
              <solid-ui-combobox-option value="same-denominator">Same denominator</solid-ui-combobox-option>
              <solid-ui-combobox-option value="different-denominators">Different denominators</solid-ui-combobox-option>
              <solid-ui-combobox-option value="mixed-denominators">Mixed denominators</solid-ui-combobox-option>
            </solid-ui-combobox>
          </label>
        </div>
      </fieldset>
      <div class="practice-layout">
        <section>
          <h2>Practice online</h2>
          <p>Answer 10 timed fraction questions. Answers may be equivalent fractions.</p>
          <solid-ui-button variant="primary" @click=${() => this.dispatchEvent(new Event('fractions-start'))}>
            Start practice
          </solid-ui-button>
        </section>
        <slot name="planner"></slot>
      </div>
      <slot name="print"></slot>
    `
  }
}
