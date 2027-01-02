import { html, LitElement } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import styles from './TimesTablesSettings.styles.css'
import { availableTables, roundSize } from './timesTables'

import 'solid-ui/components/button'

@customElement('questionaire-times-tables-settings')
export default class TimesTablesSettings extends LitElement {
  static styles = styles

  @property({ attribute: false })
  accessor tables: readonly number[] = []

  @property({ type: Boolean })
  accessor storageReady = false

  @property({ type: Boolean })
  accessor loadingSaved = false

  @property({ type: Number })
  accessor savedCount = 0

  @property({ type: String })
  accessor readError = ''

  private select (tables: number[]): void {
    this.dispatchEvent(new CustomEvent('times-tables-selection', { detail: tables }))
  }

  private toggle (table: number): void {
    this.select(this.tables.includes(table)
      ? this.tables.filter(selected => selected !== table)
      : [...this.tables, table].sort((left, right) => left - right))
  }

  protected firstUpdated (): void {
    this.renderRoot.querySelector<HTMLElement>('h1')?.focus()
  }

  render () {
    return html`
      <nav aria-label="Breadcrumb">
        <solid-ui-button variant="ghost" @click=${() => this.dispatchEvent(new Event('times-tables-back'))}>Math</solid-ui-button>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Times tables</span>
      </nav>
      <h1 tabindex="-1">Times tables</h1>
      <fieldset>
        <legend>Choose your tables</legend>
        <div class="selection-actions">
          <solid-ui-button variant="secondary" @click=${() => this.select([...availableTables])}>Select all</solid-ui-button>
          <solid-ui-button variant="ghost" @click=${() => this.select([])}>Clear selection</solid-ui-button>
        </div>
        <div class="table-grid">
          ${availableTables.map(table => html`
            <button type="button" aria-label="${table} times table" aria-pressed=${this.tables.includes(table)}
              @click=${() => this.toggle(table)}>${table}</button>
          `)}
        </div>
      </fieldset>
      <div class="practice-layout">
        <section aria-labelledby="practice-online">
          <h2 id="practice-online">Practice online</h2>
          <p>Answer ${roundSize} timed multiplication questions from your selected tables.</p>
          <solid-ui-button variant="primary" ?disabled=${!this.tables.length}
            @click=${() => this.dispatchEvent(new Event('times-tables-start'))}>Start practice</solid-ui-button>
        </section>
        <slot name="planner"></slot>
      </div>
      <section aria-labelledby="further-practice">
        <h2 id="further-practice">Further practice</h2>
        ${!this.storageReady ? html`<p>Saved practice is unavailable until your Questionnaire workspace is ready.</p>`
          : this.loadingSaved ? html`<p role="status">Loading saved practice…</p>`
            : this.readError ? html`
              <p role="alert">${this.readError}</p>
              <solid-ui-button variant="secondary" @click=${() => this.dispatchEvent(new Event('times-tables-reload'))}>Reload saved practice</solid-ui-button>
            ` : this.savedCount ? html`
              <p>${this.savedCount} ${this.savedCount === 1 ? 'fact' : 'facts'} saved in your Pod.</p>
              <solid-ui-button variant="secondary" @click=${() => this.dispatchEvent(new Event('times-tables-replay'))}>Replay saved facts</solid-ui-button>
            ` : html`<p>No facts saved for further practice.</p>`}
      </section>
      <slot name="print"></slot>
    `
  }
}
