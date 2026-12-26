import { html } from 'lit'
import { customElement, WebComponent } from 'solid-ui'
import styles from './StudyPlannerProgressRing.styles.css'

@customElement('study-planner-progress-ring')
export default class StudyPlannerProgressRing extends WebComponent {
  static styles = styles

  get completed (): number {
    return Number(this.getAttribute('completed') ?? 0)
  }

  get total (): number {
    return Number(this.getAttribute('total') ?? 0)
  }

  protected render () {
    const percentage = this.total ? Math.round((this.completed / this.total) * 100) : 0
    const circumference = 2 * Math.PI * 34
    const offset = circumference - (percentage / 100) * circumference
    return html`
      <div class="progress-ring" aria-label=${`${percentage}% complete`}>
        <svg viewBox="0 0 80 80" aria-hidden="true">
          <circle class="progress-ring-track" cx="40" cy="40" r="34"></circle>
          <circle class="progress-ring-value" cx="40" cy="40" r="34"
            stroke-dasharray=${circumference} stroke-dashoffset=${offset}></circle>
        </svg>
        <strong>${percentage}%</strong>
      </div>
    `
  }
}
