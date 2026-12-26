import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import styles from './StudyPlannerWeek.styles.css'

import 'solid-ui/components/button'

export type StudyPlannerWeekDay = {
  date: string
  label: string
  dayNumber: string
  hasTasks: boolean
}

@customElement('study-planner-week')
export default class StudyPlannerWeek extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor days: StudyPlannerWeekDay[] = []

  @property({ attribute: false })
  accessor selectedDates: string[] = []

  @property()
  accessor rangeLabel = ''

  private dispatchAction (name: string, detail?: Record<string, string>) {
    this.dispatchEvent(new CustomEvent(name, {
      detail,
      bubbles: true,
      composed: true
    }))
  }

  protected render () {
    return html`
      <section class="week-card" aria-labelledby="study-planner-week-heading">
        <div class="week-heading">
          <div>
            <h2 id="study-planner-week-heading">This week</h2>
            <p>${this.rangeLabel}</p>
          </div>
          <div class="week-actions">
            <solid-ui-button variant="secondary" aria-label="Previous week"
              @click=${() => this.dispatchAction('study-planner-week-previous')}>‹</solid-ui-button>
            <solid-ui-button variant="secondary" @click=${() => this.dispatchAction('study-planner-week-today')}>Today</solid-ui-button>
            <solid-ui-button variant="secondary" aria-label="Next week"
              @click=${() => this.dispatchAction('study-planner-week-next')}>›</solid-ui-button>
          </div>
        </div>
        <p class="week-help">Select any days to view together. Select a day again to remove it.</p>
        <div class="days" role="group" aria-label="Days in this week">
          ${this.days.map(day => {
            const selected = this.selectedDates.includes(day.date)
            return html`
              <button type="button" class=${selected ? 'day day--selected' : 'day'}
                aria-pressed=${selected ? 'true' : 'false'}
                @click=${() => this.dispatchAction('study-planner-week-day-toggle', { date: day.date })}>
                <span>${day.label}</span>
                <strong>${day.dayNumber}</strong>
                <small>${selected ? '✓' : day.hasTasks ? '•' : ''}</small>
              </button>
            `
          })}
        </div>
      </section>
    `
  }
}
