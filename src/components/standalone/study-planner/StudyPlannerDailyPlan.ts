import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { StudyPlannerDay, StudyPlannerTask } from './studyPlannerTypes'
import styles from './StudyPlannerDailyPlan.styles.css'

import 'solid-ui/components/button'
import '~icons/lucide/pencil'
import '~icons/lucide/trash-2'

const localDate = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

@customElement('study-planner-daily-plan')
export default class StudyPlannerDailyPlan extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor days: StudyPlannerDay[] = []

  @property()
  accessor selectedDate = ''

  @property()
  accessor taskText = ''

  @property()
  accessor editingTask: string | null = null

  @property()
  accessor editingText = ''

  @property()
  accessor editingDate = ''

  @property({ attribute: false })
  accessor onDateChange: (date: string) => void = () => {}

  @property({ attribute: false })
  accessor onTaskTextChange: (text: string) => void = () => {}

  @property({ attribute: false })
  accessor onAddTask: (event: SubmitEvent) => void = () => {}

  @property({ attribute: false })
  accessor onToggleTask: (date: string, task: StudyPlannerTask, completed: boolean) => void = () => {}

  @property({ attribute: false })
  accessor onBeginEditing: (task: StudyPlannerTask, date: string) => void = () => {}

  @property({ attribute: false })
  accessor onSaveEditing: (date: string, task: StudyPlannerTask) => void = () => {}

  @property({ attribute: false })
  accessor onCancelEditing: () => void = () => {}

  @property({ attribute: false })
  accessor onRemoveTask: (date: string, id: string) => void = () => {}

  @property({ attribute: false })
  accessor onEditText: (text: string) => void = () => {}

  @property({ attribute: false })
  accessor onEditDate: (date: string) => void = () => {}

  @property({ attribute: false })
  accessor onEditingKeydown: (event: KeyboardEvent, date: string, task: StudyPlannerTask) => void = () => {}

  @property({ attribute: false })
  accessor onAddForDate: (date: string) => void = () => {}

  private taskResourceLabel (task: StudyPlannerTask): { prefix: string, label: string } {
    const match = task.text.match(/^(Complete [^:]+:\s*)(.+)$/)
    return match
      ? { prefix: match[1], label: match[2] }
      : { prefix: '', label: task.text }
  }

  private openTaskResource (event: MouseEvent, task: StudyPlannerTask): void {
    event.stopPropagation()
    if (!task.resource) return
    this.dispatchEvent(new CustomEvent('questionaire-home-open', {
      bubbles: true,
      composed: true,
      detail: {
        resource: task.resource,
        label: this.taskResourceLabel(task).label,
        retake: false
      }
    }))
  }

  private retakeParagraph (event: MouseEvent, task: StudyPlannerTask): void {
    event.stopPropagation()
    if (!task.resource) return
    this.dispatchEvent(new CustomEvent('questionaire-home-open', {
      bubbles: true,
      composed: true,
      detail: {
        resource: task.resource,
        label: this.taskResourceLabel(task).label,
        retake: true
      }
    }))
  }

  private isParagraphResource (task: StudyPlannerTask): boolean {
    return Boolean(task.resource?.uri && /paragraph/i.test(decodeURIComponent(task.resource.uri)))
  }

  private renderTask (task: StudyPlannerTask, date: string, removable: boolean) {
    const editing = this.editingTask === this.taskKey(date, task.id)
    const resourceLabel = task.resource ? this.taskResourceLabel(task) : null
    return html`
      <li class=${task.completed ? 'task task--complete' : 'task'}>
        ${editing
          ? html`
            <div class="task-edit-fields">
              <input class="task-edit" aria-label=${`Edit ${task.text}`} .value=${this.editingText}
                @input=${(event: Event) => this.onEditText((event.target as HTMLInputElement).value)}
                @keydown=${(event: KeyboardEvent) => this.onEditingKeydown(event, date, task)}>
              <label class="task-date-edit">Due date
                <input type="date" aria-label=${`Due date for ${task.text}`} .value=${this.editingDate}
                  @change=${(event: Event) => this.onEditDate((event.target as HTMLInputElement).value)}>
              </label>
              <div class="task-actions">
                <button type="button" aria-label="Save task" @click=${() => this.onSaveEditing(date, task)}>Save</button>
                <button type="button" aria-label="Cancel editing task" @click=${this.onCancelEditing}>Cancel</button>
              </div>
            </div>
          `
          : html`
            <div class="task-main">
              <label>
                <input type="checkbox" .checked=${task.completed}
                  @change=${(event: Event) => this.onToggleTask(date, task, (event.target as HTMLInputElement).checked)}>
              </label>
              ${resourceLabel
                ? html`
                  <div class="task-content">
                    <span class="task-prefix">${resourceLabel.prefix}</span>
                    <button type="button" class="task-resource-link" aria-label=${`Open ${resourceLabel.label}`}
                      @click=${(event: MouseEvent) => this.openTaskResource(event, task)}>${resourceLabel.label}</button>
                    ${task.completed && this.isParagraphResource(task)
                      ? html`<button type="button" class="task-retake" @click=${(event: MouseEvent) => this.retakeParagraph(event, task)}>
                          Retake
                        </button>`
                      : nothing}
                    <button type="button" class="task-edit-trigger" aria-label=${`Edit ${task.text}`}
                      @click=${() => this.onBeginEditing(task, date)}>
                      <icon-lucide-pencil aria-hidden="true"></icon-lucide-pencil>
                    </button>
                  </div>
                `
                : html`
                  <button type="button" class="task-text" aria-label=${`Edit ${task.text}`}
                    @click=${() => this.onBeginEditing(task, date)}>${task.text}</button>
                `}
            </div>
            ${removable
              ? html`<button type="button" aria-label=${`Remove ${task.text}`}
                  @click=${() => this.onRemoveTask(date, task.id)}>
                  <icon-lucide-trash-2 aria-hidden="true"></icon-lucide-trash-2>
                </button>`
              : nothing}
          `}
      </li>
    `
  }

  private taskKey (date: string, id: string): string {
    return `${date}:${id}`
  }

  private formatDate (date: string): string {
    return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
      .format(new Date(`${date}T00:00:00`))
  }

  private listHeading (): string {
    const current = localDate(new Date())
    const yesterday = new Date(`${current}T12:00:00`)
    yesterday.setDate(yesterday.getDate() - 1)
    const tomorrow = new Date(`${current}T12:00:00`)
    tomorrow.setDate(tomorrow.getDate() + 1)
    const format = (date: Date): string => date.toISOString().slice(0, 10)
    if (this.selectedDate === current) return 'Today’s list'
    if (this.selectedDate === format(yesterday)) return 'Yesterday’s list'
    if (this.selectedDate === format(tomorrow)) return 'Tomorrow’s list'
    return `${this.formatDate(this.selectedDate)} list`
  }

  protected render () {
    const selectedDays = [...this.days].sort((left, right) => left.date.localeCompare(right.date))
    if (selectedDays.length === 1) {
      const day = selectedDays[0]
      const completed = day.tasks.filter(task => task.completed).length
      return html`
        <div class="date-row">
          <label for="study-planner-date">Day</label>
          <input id="study-planner-date" type="date" .value=${this.selectedDate}
            @change=${(event: Event) => this.onDateChange((event.target as HTMLInputElement).value)}>
          <span>${this.formatDate(this.selectedDate)}</span>
        </div>
        <form class="add" @submit=${this.onAddTask}>
          <label for="study-planner-task">Add something to study</label>
          <div>
            <input id="study-planner-task" .value=${this.taskText} maxlength="160"
              @input=${(event: Event) => this.onTaskTextChange((event.target as HTMLInputElement).value)}
              placeholder="Read ten pages, revise vocabulary…" autocomplete="off">
            <solid-ui-button type="submit" variant="primary">Add</solid-ui-button>
          </div>
        </form>
        <section class="list" aria-labelledby="study-planner-list-heading">
          <div class="list-heading">
            <h2 id="study-planner-list-heading">${this.listHeading()}</h2>
            <span>${completed} of ${day.tasks.length} complete</span>
          </div>
          ${day.tasks.length
            ? html`<ul>${day.tasks.map(task => this.renderTask(task, day.date, true))}</ul>`
            : html`<p class="empty">Add your first study task for this day.</p>`}
        </section>
      `
    }
    return html`
      <div class="selected-day-list">
        ${selectedDays.length
          ? selectedDays.map(day => {
            const completed = day.tasks.filter(task => task.completed).length
            return html`
              <article class="list selected-day-card" data-date=${day.date}>
                <div class="list-heading">
                  <div><h2>${day.date === localDate(new Date()) ? 'Today’s tasks' : `${this.formatDate(day.date)}’s tasks`}</h2>
                    <p class="selected-day-date">${this.formatDate(day.date)}</p></div>
                  <span>${completed} of ${day.tasks.length} done</span>
                </div>
                ${day.tasks.length
                  ? html`<ul>${day.tasks.map(task => this.renderTask(task, day.date, true))}</ul>`
                  : html`<p class="empty">Nothing planned for this day yet.</p>`}
                <button type="button" class="add-day" @click=${() => this.onAddForDate(day.date)}>+ <span>Add a task</span></button>
              </article>
            `
          })
          : html`<p class="empty">Select at least one day to see its plan.</p>`}
      </div>
    `
  }
}
