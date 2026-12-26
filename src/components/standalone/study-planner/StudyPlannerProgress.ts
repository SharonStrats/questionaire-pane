import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { StudyPlannerDay } from './studyPlannerTypes'
import styles from './StudyPlannerProgress.styles.css'
import './StudyPlannerProgressRing'

@customElement('study-planner-progress')
export default class StudyPlannerProgress extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor days: StudyPlannerDay[] = []

  @property()
  accessor rangeStart = ''

  @property()
  accessor rangeEnd = ''

  @property({ attribute: false })
  accessor onRangeStartChange: (date: string) => void = () => {}

  @property({ attribute: false })
  accessor onRangeEndChange: (date: string) => void = () => {}

  @property({ attribute: false })
  accessor onOpenDay: (date: string) => void = () => {}

  @property({ attribute: false })
  accessor onDragStart: (event: DragEvent, task: StudyPlannerDay['tasks'][number], date: string) => void = () => {}

  @property({ attribute: false })
  accessor onDragEnd: () => void = () => {}

  @property({ attribute: false })
  accessor onDragOver: (event: DragEvent, date: string) => void = () => {}

  @property({ attribute: false })
  accessor onDragLeave: (event: DragEvent, date: string) => void = () => {}

  @property({ attribute: false })
  accessor onDrop: (event: DragEvent, date: string) => void = () => {}

  @property()
  accessor dropTargetDate = ''

  private subjectForTask (task: StudyPlannerDay['tasks'][number]): string {
    if (task.subject?.trim()) return task.subject.trim()
    const value = `${task.text} ${task.resource?.uri ?? ''}`.toLowerCase()
    if (value.includes('english') || value.includes('paragraph') || value.includes('essay')) return 'English'
    if (value.includes('math') || value.includes('fraction') || value.includes('algebra')) return 'Maths'
    if (value.includes('science') || value.includes('chemistry') || value.includes('biology')) return 'Science'
    return 'General'
  }

  private progress (): { total: number, completed: number } {
    return this.days.reduce((summary, day) => ({
      total: summary.total + day.tasks.length,
      completed: summary.completed + day.tasks.filter(task => task.completed).length
    }), { total: 0, completed: 0 })
  }

  private renderDayTask (task: StudyPlannerDay['tasks'][number], date: string) {
    return html`
      <li class="progress-task" draggable="true"
        @dragstart=${(event: DragEvent) => this.onDragStart(event, task, date)}
        @dragend=${this.onDragEnd}>
        <input type="checkbox" .checked=${task.completed} tabindex="-1" aria-label=${task.text}>
        <span>${task.text}</span>
      </li>
    `
  }

  protected render () {
    const summary = this.progress()
    const subjects = new Map<string, { total: number, completed: number }>()
    this.days.flatMap(day => day.tasks).forEach(task => {
      const subject = this.subjectForTask(task)
      const current = subjects.get(subject) ?? { total: 0, completed: 0 }
      subjects.set(subject, {
        total: current.total + 1,
        completed: current.completed + (task.completed ? 1 : 0)
      })
    })
    const invalidRange = this.rangeStart > this.rangeEnd
    return html`
      <section class="progress-overview">
        <div>
          <h2>Progress overview</h2>
          <p>See what you finished in the dates you select.</p>
        </div>
        <div class="range">
          <div><label for="study-planner-range-start">From</label><input id="study-planner-range-start"
            type="date" .value=${this.rangeStart}
            @change=${(event: Event) => this.onRangeStartChange((event.target as HTMLInputElement).value)}></div>
          <div><label for="study-planner-range-end">To</label><input id="study-planner-range-end"
            type="date" .value=${this.rangeEnd}
            @change=${(event: Event) => this.onRangeEndChange((event.target as HTMLInputElement).value)}></div>
        </div>
      </section>
      ${invalidRange
        ? html`<p class="status" role="status">Choose a start date before the end date.</p>`
        : html`
          <div class="progress-grid">
            <section class="progress-subjects">
              <h2>Progress by subject</h2>
              <p>Completed tasks out of everything planned.</p>
              ${[...subjects.entries()].map(([subject, value]) => html`
                <div class="subject-row">
                  <div><span class="subject-badge subject-${subject.toLowerCase()}">${subject}</span>
                    <span>${value.completed} of ${value.total} done</span></div>
                  <progress max=${value.total} value=${value.completed}>${value.completed} of ${value.total}</progress>
                </div>
              `)}
              ${subjects.size === 0 ? html`<p class="day-empty">No tasks in this date range.</p>` : nothing}
            </section>
            <section class="overall-card">
              <h2>Overall completion</h2>
              <study-planner-progress-ring completed=${summary.completed} total=${summary.total}></study-planner-progress-ring>
              <strong>${summary.completed} of ${summary.total} complete</strong>
              <p>${summary.total - summary.completed} still to do</p>
            </section>
          </div>
          <div class="progress-summary">
            <span>${this.days.length} days</span>
            <strong>${summary.completed} of ${summary.total} tasks complete</strong>
          </div>
          <section class="day-by-day">
            <h2>Day by day</h2>
            <p>Open a day to see its tasks.</p>
            <div class="day-grid">
              ${this.days.map(day => {
                const completed = day.tasks.filter(task => task.completed).length
                const cardClass = this.dropTargetDate === day.date ? 'day-row day-card--drop-target' : 'day-row'
                return html`
                  <article class=${cardClass}
                    @dragover=${(event: DragEvent) => this.onDragOver(event, day.date)}
                    @dragleave=${(event: DragEvent) => this.onDragLeave(event, day.date)}
                    @drop=${(event: DragEvent) => this.onDrop(event, day.date)}>
                    <strong>${day.date}</strong>
                    <span>${completed} of ${day.tasks.length} done</span>
                    <ul>${day.tasks.map(task => this.renderDayTask(task, day.date))}</ul>
                    <button class="view-day" type="button" @click=${() => this.onOpenDay(day.date)}>
                      <span aria-hidden="true">›</span><span class="visually-hidden">Open this day</span>
                    </button>
                  </article>
                `
              })}
            </div>
          </section>
        `}
    `
  }
}
