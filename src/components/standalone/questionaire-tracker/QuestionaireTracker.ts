import { html, nothing, type PropertyValues } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import { loadStudyTracker, saveStudyTracker, type StudyTrackerData, type StudyTrackerTask } from '../../../service/studyTrackerPersistence'
import styles from './QuestionaireTracker.styles.css'

import 'solid-ui/components/button'
import '~icons/lucide/calendar-days'
import '~icons/lucide/check'
import '~icons/lucide/trash-2'

type TrackerTask = {
  id: string
  text: string
  completed: boolean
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
      day.tasks.push({ id: task.id, text: task.text, completed: task.completed })
      days.set(task.date, day)
    })
    return [...days.values()]
  }

  private tasksFromDays (days: readonly TrackerDay[]): StudyTrackerTask[] {
    return days.flatMap(day => day.tasks.map(task => ({ ...task, date: day.date })))
  }

  private async save (days: TrackerDay[]): Promise<void> {
    this.days = days
    if (!this.store || !this.user || !this.trackerData) {
      this.error = 'Your study tracker is unavailable until you are signed in.'
      return
    }
    try {
      this.trackerData = await saveStudyTracker(this.store, this.user, this.trackerData, this.tasksFromDays(days))
      this.error = ''
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Your study tracker could not be saved.'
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
    return html`
      <li class=${task.completed ? 'tracker-task tracker-task--complete' : 'tracker-task'}>
        <label>
          <input type="checkbox" .checked=${task.completed}
            @change=${(event: Event) => this.updateTask(date, task.id, { completed: (event.target as HTMLInputElement).checked })}>
          <span>${task.text}</span>
        </label>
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
                <article class="tracker-day-card">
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
    if (this.loading) return html`<p class="tracker-status" role="status">Loading your study tracker…</p>`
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
