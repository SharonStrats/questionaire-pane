import { html, LitElement } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import styles from './DivisionSettings.styles.css'
import { divisionDifficulties, divisionRoundSize, type DivisionDifficulty } from './division'
import 'solid-ui/components/button'

@customElement('questionaire-division-settings')
export default class DivisionSettings extends LitElement {
  static styles = styles
  @property({ attribute: false }) accessor difficulty: DivisionDifficulty = 'two-by-one'
  @property({ type: Boolean }) accessor storageReady = false
  @property({ type: Boolean }) accessor loadingSaved = false
  @property({ type: Number }) accessor savedCount = 0
  @property({ type: String }) accessor readError = ''

  render () {
    const labels: Record<DivisionDifficulty, string> = {
      'two-by-one': '2-digit ÷ 1-digit',
      'three-by-one': '3-digit ÷ 1-digit',
      'three-by-two': '3-digit ÷ 2-digit'
    }
    return html`
      <nav aria-label="Breadcrumb"><solid-ui-button variant="ghost" @click=${() => this.dispatchEvent(new Event('division-back'))}>Math</solid-ui-button>
        <span aria-hidden="true">/</span><span aria-current="page">Long division</span></nav>
      <h1 tabindex="-1">Long division</h1>
      <fieldset><legend>Choose a level</legend><div class="difficulty-grid">
        ${divisionDifficulties.map(level => html`<button type="button" aria-pressed=${this.difficulty === level}
          @click=${() => { this.difficulty = level; this.dispatchEvent(new CustomEvent('division-selection', { detail: level })) }}>
          ${labels[level]}</button>`)}
      </div></fieldset>
      <div class="practice-layout">
        <section><h2>Practice online</h2><p>Work through ${divisionRoundSize} long-division questions. Enter the quotient and remainder.</p>
          <solid-ui-button variant="primary" @click=${() => this.dispatchEvent(new Event('division-start'))}>Start practice</solid-ui-button>
        </section>
        <slot name="planner"></slot>
      </div>
      <slot name="print"></slot>
      <section><h2>Further practice</h2>
        ${!this.storageReady ? html`<p>Saved practice is unavailable until your Questionnaire workspace is ready.</p>`
          : this.loadingSaved ? html`<p role="status">Loading saved practice…</p>`
            : this.readError ? html`<p role="alert">${this.readError}</p><solid-ui-button variant="secondary" @click=${() => this.dispatchEvent(new Event('division-reload'))}>Reload saved practice</solid-ui-button>`
              : this.savedCount ? html`<p>${this.savedCount} ${this.savedCount === 1 ? 'problem' : 'problems'} saved in your Pod.</p><solid-ui-button variant="secondary" @click=${() => this.dispatchEvent(new Event('division-replay'))}>Replay saved problems</solid-ui-button>`
                : html`<p>No problems saved for further practice.</p>`}
      </section>
    `
  }
}
