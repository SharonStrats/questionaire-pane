import { html, nothing, type PropertyValues } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, showDialog, WebComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import { loadStudyTracker, saveStudyTracker, type StudyTrackerData, type StudyTrackerTask } from '../../../service/studyTrackerPersistence'
import styles from './StudyPlanner.styles.css'
import StudyPlannerAddDialog from './StudyPlannerAddDialog'
import StudyPlannerPrintDialog, { type StudyPlannerPrintDay } from './StudyPlannerPrintDialog'
import './StudyPlannerWeek'
import './StudyPlannerProgress'
import './StudyPlannerSidebar'
import './StudyPlannerDailyPlan'
import type { StudyPlannerWeekDay } from './StudyPlannerWeek'
import type { StudyPlannerDay, StudyPlannerTask } from './studyPlannerTypes'

import 'solid-ui/components/button'
import 'solid-ui/components/spinner'
import '~icons/lucide/calendar-days'
import '~icons/lucide/list-checks'
import '~icons/lucide/arrow-up-right'
import '~icons/lucide/printer'

type StudyPlannerTab = 'daily' | 'progress'

const localDate = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const today = (): string => localDate(new Date())

const startOfWeek = (date: string): string => {
  const value = new Date(`${date}T12:00:00`)
  const day = value.getDay()
  value.setDate(value.getDate() - (day === 0 ? 6 : day - 1))
  return localDate(value)
}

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

@customElement('study-planner')
export default class StudyPlanner extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor user: NamedNode | null = null

  @property({ attribute: false })
  accessor store: LiveStore | null = null

  @state()
  private accessor selectedDate = today()

  @state()
  private accessor weekStart = startOfWeek(today())

  @state()
  private accessor selectedDates: string[] = [today()]

  @state()
  private accessor activeTab: StudyPlannerTab = 'daily'

  @state()
  private accessor rangeStart = shiftDate(today(), -4)

  @state()
  private accessor rangeEnd = today()

  @state()
  private accessor taskText = ''

  @state()
  private accessor days: StudyPlannerDay[] = []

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

  private get currentDay (): StudyPlannerDay {
    return this.days.find(day => day.date === this.selectedDate) ?? { date: this.selectedDate, tasks: [] }
  }

  private get weekDays (): StudyPlannerWeekDay[] {
    return Array.from({ length: 7 }, (_, index) => {
      const date = shiftDate(this.weekStart, index)
      const value = new Date(`${date}T12:00:00`)
      return {
        date,
        label: new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(value),
        dayNumber: new Intl.DateTimeFormat(undefined, { day: 'numeric' }).format(value),
        hasTasks: this.dayForDate(date).tasks.length > 0
      }
    })
  }

  private weekRangeLabel (): string {
    const end = shiftDate(this.weekStart, 6)
    const format = (date: string) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
      .format(new Date(`${date}T12:00:00`))
    return `${format(this.weekStart)} – ${format(end)}`
  }

  private handleWeekDayToggle (event: CustomEvent<{ date: string }>): void {
    const date = event.detail.date
    const selected = this.selectedDates.includes(date)
    this.selectedDates = selected
      ? this.selectedDates.filter(item => item !== date)
      : [...this.selectedDates, date]
    this.selectedDate = date
  }

  private handleWeekToday (): void {
    this.weekStart = startOfWeek(today())
    this.selectedDate = today()
    this.selectedDates = [today()]
  }

  private handleWeekMove (offset: number): void {
    this.weekStart = shiftDate(this.weekStart, offset * 7)
  }

  private handleSelectedDateChange (date: string): void {
    this.selectedDate = date
    this.selectedDates = [date]
  }

  private dayForDate (date: string): StudyPlannerDay {
    return this.days.find(day => day.date === date) ?? { date, tasks: [] }
  }

  private get progressDays (): StudyPlannerDay[] {
    if (this.rangeStart > this.rangeEnd) return []
    const dates: string[] = []
    let date = this.rangeStart
    while (date <= this.rangeEnd) {
      dates.push(date)
      date = shiftDate(date, 1)
    }
    return dates.map(date => this.dayForDate(date))
  }

  private get selectedDays (): StudyPlannerDay[] {
    return [...this.selectedDates]
      .sort()
      .map(date => this.dayForDate(date))
  }

  private async load (): Promise<void> {
    this.loading = true
    if (!this.store || !this.user) {
      this.error = 'Your Study Planner is unavailable until you are signed in.'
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
      this.error = error instanceof Error ? error.message : 'Your Study Planner could not be loaded.'
    } finally {
      this.loading = false
    }
  }

  private daysFromTasks (tasks: readonly StudyTrackerTask[]): StudyPlannerDay[] {
    const days = new Map<string, StudyPlannerDay>()
    tasks.forEach(task => {
      const day = days.get(task.date) ?? { date: task.date, tasks: [] }
      day.tasks.push({
        id: task.id,
        text: task.text,
        completed: task.completed,
        ...(task.subject ? { subject: task.subject } : {}),
        ...(task.reminderTime ? { reminderTime: task.reminderTime } : {}),
        ...(task.resource ? { resource: task.resource } : {})
      })
      days.set(task.date, day)
    })
    return [...days.values()]
  }

  private tasksFromDays (days: readonly StudyPlannerDay[]): StudyTrackerTask[] {
    return days.flatMap(day => day.tasks.map(task => ({ ...task, date: day.date })))
  }

  private async save (days: StudyPlannerDay[]): Promise<boolean> {
    const previousDays = this.days
    this.days = days
    if (!this.store || !this.user || !this.trackerData) {
      this.error = 'Your Study Planner is unavailable until you are signed in.'
      this.days = previousDays
      return false
    }
    try {
      this.trackerData = await saveStudyTracker(this.store, this.user, this.trackerData, this.tasksFromDays(days))
      this.error = ''
      return true
    } catch (error) {
      this.days = previousDays
      this.error = error instanceof Error ? error.message : 'Your Study Planner could not be saved.'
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

  private openAddTaskDialog (): void {
    this.openAddTaskDialogForDate()
  }

  private openAddTaskDialogForDate (date?: string): void {
    if (!this.store || !this.user) return
    showDialog<StudyPlannerAddDialog>(StudyPlannerAddDialog, {
      props: {
        taskMode: true,
        ...(date ? { initialDate: date } : {}),
        store: this.store,
        user: this.user,
        onSaved: (data: StudyTrackerData) => {
          this.trackerData = data
          this.days = this.daysFromTasks(data.tasks)
          this.error = ''
        }
      }
    })
  }

  private openPrintDialog (): void {
    if (!this.selectedDates.length) return
    const days: StudyPlannerPrintDay[] = this.selectedDays.map(day => ({
      date: day.date,
      tasks: day.tasks.map(task => ({ text: task.text, completed: task.completed }))
    }))
    showDialog<StudyPlannerPrintDialog>(StudyPlannerPrintDialog, {
      props: { days }
    })
  }

  private updateTask (date: string, id: string, change: Partial<StudyPlannerTask>): void {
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

  private beginEditing (task: StudyPlannerTask, date: string): void {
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

  private async saveEditing (date: string, task: StudyPlannerTask): Promise<void> {
    const text = this.editingText.trim()
    if (!text) return
    if (!isValidDate(this.editingDate)) {
      this.error = 'Choose a valid due date.'
      return
    }
    if (await this.save(this.daysWithTaskMoved(date, { ...task, text }, this.editingDate))) this.cancelEditing()
  }

  private daysWithTaskMoved (fromDate: string, task: StudyPlannerTask, toDate: string): StudyPlannerDay[] {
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

  private handleTaskDragStart (event: DragEvent, task: StudyPlannerTask, date: string): void {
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

  private handleEditingKeydown (event: KeyboardEvent, date: string, task: StudyPlannerTask): void {
    if (event.key === 'Escape') {
      event.preventDefault()
      this.cancelEditing()
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void this.saveEditing(date, task)
    }
  }

  private renderWeek (): unknown {
    return html`
      <study-planner-week
        .days=${this.weekDays}
        .selectedDates=${this.selectedDates}
        .rangeLabel=${this.weekRangeLabel()}
        @study-planner-week-day-toggle=${(event: CustomEvent<{ date: string }>) => this.handleWeekDayToggle(event)}
        @study-planner-week-today=${this.handleWeekToday}
        @study-planner-week-previous=${() => this.handleWeekMove(-1)}
        @study-planner-week-next=${() => this.handleWeekMove(1)}
      ></study-planner-week>
      <div class="study-planner-selected-heading">
        <div>
          <h2>Selected days</h2>
          <p>${this.selectedDates.length} ${this.selectedDates.length === 1 ? 'day' : 'days'} selected</p>
        </div>
        <div class="study-planner-selection-actions">
          <solid-ui-button variant="secondary" @click=${() => { this.selectedDates = [] }}>Clear selection</solid-ui-button>
          <solid-ui-button variant="primary" ?disabled=${!this.selectedDates.length}
            @click=${() => this.openPrintDialog()}>
            <icon-lucide-printer slot="left-icon" aria-hidden="true"></icon-lucide-printer>
            Print selected days
          </solid-ui-button>
        </div>
      </div>
    `
  }

  private renderProgress () {
    return html`
      <study-planner-progress
        .days=${this.progressDays}
        .rangeStart=${this.rangeStart}
        .rangeEnd=${this.rangeEnd}
        .dropTargetDate=${this.dropTargetDate}
        .onRangeStartChange=${(date: string) => { this.rangeStart = date }}
        .onRangeEndChange=${(date: string) => { this.rangeEnd = date }}
        .onOpenDay=${(date: string) => { this.handleSelectedDateChange(date); this.activeTab = 'daily' }}
        .onDragStart=${(event: DragEvent, task: StudyPlannerTask, date: string) => this.handleTaskDragStart(event, task, date)}
        .onDragEnd=${() => this.handleTaskDragEnd()}
        .onDragOver=${(event: DragEvent, date: string) => this.handleDayDragOver(event, date)}
        .onDragLeave=${(event: DragEvent, date: string) => this.handleDayDragLeave(event, date)}
        .onDrop=${(event: DragEvent, date: string) => void this.handleDayDrop(event, date)}
      ></study-planner-progress>
    `
  }

  render () {
    if (this.loading) return html`
      <p class="study-planner-status study-planner-loading" role="status">
        <solid-ui-spinner label="Loading your Study Planner"></solid-ui-spinner>
        <span>Loading your Study Planner…</span>
      </p>
    `
    return html`
      <main class="study-planner">
        <header class="study-planner-header">
          <div>
            <span class="study-planner-kicker">Study plan</span>
            <h1>Study Planner</h1>
            <p>Keep a simple list of what you want to do today.</p>
            <solid-ui-button variant="primary" @click=${this.openAddTaskDialog}>
              Add task
            </solid-ui-button>
          </div>
          <icon-lucide-calendar-days aria-hidden="true"></icon-lucide-calendar-days>
        </header>
        <div class="study-planner-tabs" role="tablist" aria-label="Study Planner views">
          <button id="study-planner-daily-tab" role="tab" type="button"
            aria-selected=${this.activeTab === 'daily'} class=${this.activeTab === 'daily' ? 'study-planner-tab study-planner-tab--active' : 'study-planner-tab'}
            @click=${() => { this.activeTab = 'daily' }}>
            <icon-lucide-list-checks aria-hidden="true"></icon-lucide-list-checks>Daily plan
          </button>
          <button id="study-planner-progress-tab" role="tab" type="button"
            aria-selected=${this.activeTab === 'progress'} class=${this.activeTab === 'progress' ? 'study-planner-tab study-planner-tab--active' : 'study-planner-tab'}
            @click=${() => { this.activeTab = 'progress' }}>
            <icon-lucide-arrow-up-right aria-hidden="true"></icon-lucide-arrow-up-right>Progress
          </button>
        </div>
        ${this.activeTab === 'daily' ? this.renderWeek() : nothing}
        ${this.error ? html`<p class="study-planner-status" role="status">${this.error}</p>` : nothing}
        <section class="study-planner-content" role="tabpanel" aria-labelledby=${this.activeTab === 'daily' ? 'study-planner-daily-tab' : 'study-planner-progress-tab'}>
          <div class="study-planner-primary">${this.activeTab === 'daily'
            ? html`<study-planner-daily-plan
                .days=${this.selectedDays}
                .selectedDate=${this.selectedDate}
                .taskText=${this.taskText}
                .editingTask=${this.editingTask}
                .editingText=${this.editingText}
                .editingDate=${this.editingDate}
                .onDateChange=${(date: string) => this.handleSelectedDateChange(date)}
                .onTaskTextChange=${(text: string) => { this.taskText = text }}
                .onAddTask=${(event: SubmitEvent) => this.addTask(event)}
                .onToggleTask=${(date: string, task: StudyPlannerTask, completed: boolean) => this.updateTask(date, task.id, { completed })}
                .onBeginEditing=${(task: StudyPlannerTask, date: string) => this.beginEditing(task, date)}
                .onSaveEditing=${(date: string, task: StudyPlannerTask) => void this.saveEditing(date, task)}
                .onCancelEditing=${() => this.cancelEditing()}
                .onRemoveTask=${(date: string, id: string) => this.removeTask(date, id)}
                .onEditText=${(text: string) => { this.editingText = text }}
                .onEditDate=${(date: string) => { this.editingDate = date }}
                .onEditingKeydown=${(event: KeyboardEvent, date: string, task: StudyPlannerTask) => this.handleEditingKeydown(event, date, task)}
                .onAddForDate=${(date: string) => this.openAddTaskDialogForDate(date)}
              ></study-planner-daily-plan>`
            : this.renderProgress()}</div>
          ${this.activeTab === 'daily'
            ? html`<study-planner-sidebar .days=${this.days}
                .onViewProgress=${() => { this.activeTab = 'progress' }}></study-planner-sidebar>`
            : nothing}
        </section>
      </main>
    `
  }
}
