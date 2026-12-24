import { html, nothing, type PropertyValues } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import { loadStudyTracker, saveStudyTracker, type StudyTrackerData, type StudyTrackerTask } from '../../../service/studyTrackerPersistence'
import styles from './QuestionaireTracker.styles.css'

import 'solid-ui/components/button'
import 'solid-ui/components/spinner'
import '~icons/lucide/calendar-days'
import '~icons/lucide/check'
import '~icons/lucide/trash-2'

type TrackerTask = {
  id: string
  text: string
  completed: boolean
  resource?: NamedNode
}

type TrackerDay = {
  date: string
  tasks: TrackerTask[]
}

type TrackerTab = 'daily' | 'progress'

const localDate = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const today = (): string => localDate(new Date())

const shiftDate = (date: string, offset: number): string => {
  const shifted = new Date(`${date}T12:00:00`)
  shifted.setDate(shifted.getDate() + offset)
  return localDate(shifted)
}

const isValidDate = (date: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const [year, month, day] = date.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
}

@customElement('questionaire-tracker')
export default class QuestionaireTracker extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor user: NamedNode | null = null

  @property({ attribute: false })
  accessor store: LiveStore | null = null

  @state()
  private accessor selectedDate = today()

  @state()
  private accessor activeTab: TrackerTab = 'daily'

  @state()
  private accessor rangeStart = shiftDate(today(), -4)

  @state()
  private accessor rangeEnd = today()

  @state()
  private accessor taskText = ''

  @state()
  private accessor days: TrackerDay[] = []

  @state()
  private accessor trackerData: StudyTrackerData | null = null

  @state()
  private accessor loading = true

  @state()
  private accessor error = ''

  @state()
  private accessor editingTask: string | null = null

  @state()
  private accessor editingText = ''

  @state()
  private accessor editingDate = ''

  @state()
  private accessor dropTargetDate = ''

  private draggedTask: { date: string, id: string } | null = null

  protected willUpdate (changed: PropertyValues<this>): void {
    if (changed.has('user') || changed.has('store')) void this.load()
  }

  connectedCallback (): void {
    super.connectedCallback()
    void this.load()
  }

  private get currentDay (): TrackerDay {
    return this.days.find(day => day.date === this.selectedDate) ?? { date: this.selectedDate, tasks: [] }
  }

  private dayForDate (date: string): TrackerDay {
    return this.days.find(day => day.date === date) ?? { date, tasks: [] }
  }

  private get progressDays (): TrackerDay[] {
    if (this.rangeStart > this.rangeEnd) return []
    const dates: string[] = []
    let date = this.rangeStart
    while (date <= this.rangeEnd) {
      dates.push(date)
      date = shiftDate(date, 1)
    }
    return dates.map(date => this.dayForDate(date))
  }

  private async load (): Promise<void> {
    this.loading = true
    if (!this.store || !this.user) {
      this.error = 'Your study tracker is unavailable until you are signed in.'
      this.loading = false
      return
    }
    try {
      this.trackerData = await loadStudyTracker(this.store, this.user)
      this.days = this.daysFromTasks(this.trackerData.tasks)
      this.error = ''
    } catch (error) {
      this.trackerData = null
      this.days = []
      this.error = error instanceof Error ? error.message : 'Your study tracker could not be loaded.'
    } finally {
      this.loading = false
    }
  }

  private daysFromTasks (tasks: readonly StudyTrackerTask[]): TrackerDay[] {
    const days = new Map<string, TrackerDay>()
    tasks.forEach(task => {
      const day = days.get(task.date) ?? { date: task.date, tasks: [] }
      day.tasks.push({
        id: task.id,
        text: task.text,
        completed: task.completed,
        ...(task.resource ? { resource: task.resource } : {})
      })
      days.set(task.date, day)
    })
    return [...days.values()]
  }

  private tasksFromDays (days: readonly TrackerDay[]): StudyTrackerTask[] {
    return days.flatMap(day => day.tasks.map(task => ({ ...task, date: day.date })))
  }

  private async save (days: TrackerDay[]): Promise<boolean> {
    const previousDays = this.days
    this.days = days
    if (!this.store || !this.user || !this.trackerData) {
      this.error = 'Your study tracker is unavailable until you are signed in.'
      this.days = previousDays
      return false
    }
    try {
      this.trackerData = await saveStudyTracker(this.store, this.user, this.trackerData, this.tasksFromDays(days))
      this.error = ''
      return true
    } catch (error) {
      this.days = previousDays
      this.error = error instanceof Error ? error.message : 'Your study tracker could not be saved.'
      return false
    }
  }

  private addTask (event: SubmitEvent): void {
    event.preventDefault()
    const text = this.taskText.trim()
    if (!text) return
    const current = this.currentDay
    const nextDay = {
      date: current.date,
      tasks: [...current.tasks, { id: `${Date.now()}-${Math.random()}`, text, completed: false }]
    }
    void this.save([...this.days.filter(day => day.date !== current.date), nextDay])
    this.taskText = ''
  }

  private updateTask (date: string, id: string, change: Partial<TrackerTask>): void {
    const current = this.dayForDate(date)
    const nextDay = {
      ...current,
      tasks: current.tasks.map(task => task.id === id ? { ...task, ...change } : task)
    }
    void this.save([...this.days.filter(day => day.date !== current.date), nextDay])
  }

  private removeTask (date: string, id: string): void {
    const current = this.dayForDate(date)
    const nextDay = { ...current, tasks: current.tasks.filter(task => task.id !== id) }
    void this.save(nextDay.tasks.length
      ? [...this.days.filter(day => day.date !== current.date), nextDay]
      : this.days.filter(day => day.date !== current.date))
  }

  private taskKey (date: string, id: string): string {
    return `${date}:${id}`
  }

  private beginEditing (task: TrackerTask, date: string): void {
    this.editingTask = this.taskKey(date, task.id)
    this.editingText = task.text
    this.editingDate = date
    this.error = ''
  }

  private cancelEditing (): void {
    this.editingTask = null
    this.editingText = ''
    this.editingDate = ''
  }

  private async saveEditing (date: string, task: TrackerTask): Promise<void> {
    const text = this.editingText.trim()
    if (!text) return
    if (!isValidDate(this.editingDate)) {
      this.error = 'Choose a valid due date.'
      return
    }
    if (await this.save(this.daysWithTaskMoved(date, { ...task, text }, this.editingDate))) this.cancelEditing()
  }

  private daysWithTaskMoved (fromDate: string, task: TrackerTask, toDate: string): TrackerDay[] {
    const current = this.dayForDate(fromDate)
    const updatedTask = { ...task, date: toDate }
    if (toDate === fromDate) {
      return [...this.days.filter(day => day.date !== fromDate), {
        ...current,
        tasks: current.tasks.map(item => item.id === task.id ? updatedTask : item)
      }]
    }
    const sourceDay = { ...current, tasks: current.tasks.filter(item => item.id !== task.id) }
    const destination = this.dayForDate(toDate)
    const nextDays = this.days.filter(day => day.date !== fromDate && day.date !== toDate)
    if (sourceDay.tasks.length) nextDays.push(sourceDay)
    nextDays.push({ ...destination, tasks: [...destination.tasks, updatedTask] })
    return nextDays
  }

  private handleTaskDragStart (event: DragEvent, task: TrackerTask, date: string): void {
    this.draggedTask = { date, id: task.id }
    event.dataTransfer?.setData('text/plain', task.text)
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
  }

  private handleTaskDragEnd (): void {
    this.draggedTask = null
    this.dropTargetDate = ''
  }

  private handleDayDragOver (event: DragEvent, date: string): void {
    if (!this.draggedTask) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
    this.dropTargetDate = date
  }

  private handleDayDragLeave (event: DragEvent, date: string): void {
    const card = event.currentTarget as HTMLElement
    if (card.contains(event.relatedTarget as Node | null)) return
    if (this.dropTargetDate === date) this.dropTargetDate = ''
  }

  private async handleDayDrop (event: DragEvent, date: string): Promise<void> {
    event.preventDefault()
    const dragged = this.draggedTask
    this.handleTaskDragEnd()
    if (!dragged || dragged.date === date) return
    const task = this.dayForDate(dragged.date).tasks.find(item => item.id === dragged.id)
    if (!task) return
    await this.save(this.daysWithTaskMoved(dragged.date, task, date))
  }

  private handleEditingKeydown (event: KeyboardEvent, date: string, task: TrackerTask): void {
    if (event.key === 'Escape') {
      event.preventDefault()
      this.cancelEditing()
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void this.saveEditing(date, task)
    }
  }

  private formatDate (date: string): string {
    return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
      .format(new Date(`${date}T00:00:00`))
  }

  private dailyListHeading (): string {
    const current = today()
    if (this.selectedDate === current) return 'Today’s list'
    if (this.selectedDate === shiftDate(current, -1)) return 'Yesterday’s list'
    if (this.selectedDate === shiftDate(current, 1)) return 'Tomorrow’s list'
    return `${this.formatDate(this.selectedDate)} list`
  }

  private renderTask (task: TrackerTask, date: string, removable: boolean) {
    const editing = this.editingTask === this.taskKey(date, task.id)
    // Progress-view tasks can be dragged to another day; editing the due date is
    // the keyboard-accessible way to do the same move.
    const movable = !removable && !editing
    return html`
      <li class=${task.completed ? 'tracker-task tracker-task--complete' : 'tracker-task'}
        draggable=${movable ? 'true' : 'false'}
        title=${movable ? 'Drag to another day, or select to change its due date' : nothing}
        @dragstart=${movable ? (event: DragEvent) => this.handleTaskDragStart(event, task, date) : nothing}
        @dragend=${movable ? () => this.handleTaskDragEnd() : nothing}>
        <div class="tracker-task-main">
          <label>
            <input type="checkbox" .checked=${task.completed}
              @change=${(event: Event) => this.updateTask(date, task.id, { completed: (event.target as HTMLInputElement).checked })}>
          </label>
          ${editing
            ? html`
              <div class="tracker-task-edit-fields">
                <input class="tracker-task-edit" aria-label=${`Edit ${task.text}`} .value=${this.editingText}
                  @input=${(event: Event) => { this.editingText = (event.target as HTMLInputElement).value }}
                  @keydown=${(event: KeyboardEvent) => this.handleEditingKeydown(event, date, task)}>
                <label class="tracker-task-date-edit">
                  Due date
                  <input type="date" aria-label=${`Due date for ${task.text}`} .value=${this.editingDate}
                    @change=${(event: Event) => { this.editingDate = (event.target as HTMLInputElement).value }}>
                </label>
              </div>`
            : html`<button type="button" class="tracker-task-text" aria-label=${`Edit ${task.text}`}
                @click=${() => this.beginEditing(task, date)}>${task.text}</button>`}
        </div>
        ${editing ? html`
          <span class="tracker-task-actions">
            <button type="button" aria-label="Save task" @click=${() => void this.saveEditing(date, task)}>Save</button>
            <button type="button" aria-label="Cancel editing task" @click=${() => this.cancelEditing()}>Cancel</button>
          </span>
        ` : nothing}
        ${removable ? html`
          <button type="button" aria-label=${`Remove ${task.text}`}
            @click=${() => this.removeTask(date, task.id)}>
            <icon-lucide-trash-2 aria-hidden="true"></icon-lucide-trash-2>
          </button>
        ` : nothing}
      </li>
    `
  }

  private renderDailyList () {
    const tasks = this.currentDay.tasks
    const completed = tasks.filter(task => task.completed).length
    return html`
      <div class="tracker-date-row">
        <label for="tracker-date">Day</label>
        <input id="tracker-date" type="date" .value=${this.selectedDate}
          @change=${(event: Event) => { this.selectedDate = (event.target as HTMLInputElement).value }}>
        <span>${this.formatDate(this.selectedDate)}</span>
      </div>
      <form class="tracker-add" @submit=${this.addTask}>
        <label for="tracker-task">Add something to study</label>
        <div>
          <input id="tracker-task" .value=${this.taskText} maxlength="160"
            @input=${(event: Event) => { this.taskText = (event.target as HTMLInputElement).value }}
            placeholder="Read ten pages, revise vocabulary…" autocomplete="off">
          <solid-ui-button type="submit" variant="primary">Add</solid-ui-button>
        </div>
      </form>
      <section class="tracker-list" aria-labelledby="tracker-list-heading">
        <div class="tracker-list-heading">
          <h2 id="tracker-list-heading">${this.dailyListHeading()}</h2>
          <span>${completed} of ${tasks.length} complete</span>
        </div>
        ${tasks.length
          ? html`<ul>${tasks.map(task => this.renderTask(task, this.selectedDate, true))}</ul>`
          : html`<p class="tracker-empty">Add your first study task for this day.</p>`}
      </section>
    `
  }

  private renderProgress () {
    const progressDays = this.progressDays
    const totalTasks = progressDays.reduce((count, day) => count + day.tasks.length, 0)
    const completedTasks = progressDays.reduce((count, day) =>
      count + day.tasks.filter(task => task.completed).length, 0)
    return html`
      <div class="tracker-range">
        <div>
          <label for="tracker-range-start">From</label>
          <input id="tracker-range-start" type="date" .value=${this.rangeStart}
            @change=${(event: Event) => { this.rangeStart = (event.target as HTMLInputElement).value }}>
        </div>
        <span aria-hidden="true">to</span>
        <div>
          <label for="tracker-range-end">To</label>
          <input id="tracker-range-end" type="date" .value=${this.rangeEnd}
            @change=${(event: Event) => { this.rangeEnd = (event.target as HTMLInputElement).value }}>
        </div>
      </div>
      ${this.rangeStart > this.rangeEnd
        ? html`<p class="tracker-status" role="status">Choose a start date before the end date.</p>`
        : html`
          <div class="tracker-progress-summary">
            <span>${progressDays.length} days</span>
            <strong>${completedTasks} of ${totalTasks} tasks complete</strong>
          </div>
          <div class="tracker-day-grid">
            ${progressDays.map(day => {
              const completed = day.tasks.filter(task => task.completed).length
              return html`
                <article class=${this.dropTargetDate === day.date ? 'tracker-day-card tracker-day-card--drop-target' : 'tracker-day-card'}
                  @dragover=${(event: DragEvent) => this.handleDayDragOver(event, day.date)}
                  @dragleave=${(event: DragEvent) => this.handleDayDragLeave(event, day.date)}
                  @drop=${(event: DragEvent) => void this.handleDayDrop(event, day.date)}>
                  <header>
                    <div>
                      <span class="tracker-day-card-date">${day.date === today() ? 'Today' : this.formatDate(day.date)}</span>
                      <h2>${day.date}</h2>
                    </div>
                    <span>${completed}/${day.tasks.length}</span>
                  </header>
                  ${day.tasks.length
                    ? html`<ul>${day.tasks.map(task => this.renderTask(task, day.date, false))}</ul>`
                    : html`<p class="tracker-day-empty">No tasks added.</p>`}
                  <button class="tracker-view-day" type="button"
                    @click=${() => { this.selectedDate = day.date; this.activeTab = 'daily' }}>
                    Open this day
                  </button>
                </article>
              `
            })}
          </div>
        `}
    `
  }

  render () {
    if (this.loading) return html`
      <p class="tracker-status tracker-loading" role="status">
        <solid-ui-spinner label="Loading your study tracker"></solid-ui-spinner>
        <span>Loading your study tracker…</span>
      </p>
    `
    return html`
      <main class="tracker">
        <header class="tracker-header">
          <div>
            <span class="tracker-kicker">Study plan</span>
            <h1>My tracker</h1>
            <p>Keep a simple list of what you want to do today.</p>
          </div>
          <icon-lucide-calendar-days aria-hidden="true"></icon-lucide-calendar-days>
        </header>
        <div class="tracker-tabs" role="tablist" aria-label="Tracker views">
          <button id="tracker-daily-tab" role="tab" type="button"
            aria-selected=${this.activeTab === 'daily'} class=${this.activeTab === 'daily' ? 'tracker-tab tracker-tab--active' : 'tracker-tab'}
            @click=${() => { this.activeTab = 'daily' }}>Daily list</button>
          <button id="tracker-progress-tab" role="tab" type="button"
            aria-selected=${this.activeTab === 'progress'} class=${this.activeTab === 'progress' ? 'tracker-tab tracker-tab--active' : 'tracker-tab'}
            @click=${() => { this.activeTab = 'progress' }}>Progress</button>
        </div>
        ${this.error ? html`<p class="tracker-status" role="status">${this.error}</p>` : nothing}
        <section role="tabpanel" aria-labelledby=${this.activeTab === 'daily' ? 'tracker-daily-tab' : 'tracker-progress-tab'}>
          ${this.activeTab === 'daily' ? this.renderDailyList() : this.renderProgress()}
        </section>
      </main>
    `
  }
}
