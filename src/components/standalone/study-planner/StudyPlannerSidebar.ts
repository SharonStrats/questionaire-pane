import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { StudyPlannerDay } from './studyPlannerTypes'
import styles from './StudyPlannerSidebar.styles.css'
import './StudyPlannerProgressRing'

import '~icons/lucide/arrow-up-right'
import '~icons/lucide/bell'

@customElement('study-planner-sidebar')
export default class StudyPlannerSidebar extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor days: StudyPlannerDay[] = []

  @property({ attribute: false })
  accessor onViewProgress: () => void = () => {}

  private progress (): { total: number, completed: number } {
    return this.days.reduce((summary, day) => ({
      total: summary.total + day.tasks.length,
      completed: summary.completed + day.tasks.filter(task => task.completed).length
    }), { total: 0, completed: 0 })
  }

  protected render () {
    const summary = this.progress()
    const today = new Date().toISOString().slice(0, 10)
    const upcoming = this.days
      .flatMap(day => day.tasks.map(task => ({ ...task, date: day.date })))
      .filter(task => !task.completed && task.date >= today)
      .sort((left, right) => left.date.localeCompare(right.date))[0]
    return html`
      <aside class="sidebar" aria-label="Study Planner summary">
        <article class="side-card">
          <div class="side-card-heading">
            <icon-lucide-arrow-up-right aria-hidden="true"></icon-lucide-arrow-up-right>
            <h2>Weekly progress</h2>
          </div>
          <study-planner-progress-ring completed=${summary.completed} total=${summary.total}></study-planner-progress-ring>
          <strong>${summary.completed} of ${summary.total} complete</strong>
          <p>${summary.total - summary.completed} still to do</p>
          <button type="button" @click=${this.onViewProgress}>View progress <span aria-hidden="true">›</span></button>
        </article>
        <article class="side-card">
          <div class="side-card-heading">
            <icon-lucide-bell aria-hidden="true"></icon-lucide-bell>
            <h2>Coming up</h2>
          </div>
          ${upcoming
            ? html`<strong>${upcoming.text}</strong><p>${upcoming.date === today ? 'Today' : upcoming.date}</p>`
            : html`<p>Nothing coming up.</p>`}
        </article>
      </aside>
    `
  }
}
