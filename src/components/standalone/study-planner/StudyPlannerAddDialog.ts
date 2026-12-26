import { html, nothing } from 'lit'
import { property, state } from 'lit/decorators.js'
import { DialogComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import type { QuestionnaireEntry } from '../../../standalone/library'
import { loadStudyTracker, saveStudyTracker } from '../../../service/studyTrackerPersistence'
import styles from './StudyPlannerAddDialog.styles.css'

import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-footer'
import 'solid-ui/components/button'
import '~icons/lucide/x'
import '~icons/lucide/calendar-plus'

function localDate (date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export default class StudyPlannerAddDialog extends DialogComponent<void> {
  static styles = styles

  entry!: QuestionnaireEntry
  /** Optional activity fields used by non-questionnaire learning activities. */
  activityTitle?: string
  activityResource?: NamedNode
  activityLabel?: string
  store!: LiveStore
  user!: NamedNode
  onSaved?: () => void
  initialDate?: string

  @property({ type: Boolean })
  accessor taskMode = false

  @state()
  private accessor taskName = ''

  @state()
  private accessor subject = ''

  @state()
  private accessor reminderTime = ''

  @state()
  private accessor date = localDate(new Date())

  @state()
  private accessor busy = false

  @state()
  private accessor error = ''

  connectedCallback (): void {
    super.connectedCallback()
    if (this.initialDate) this.date = this.initialDate
  }

  private async save (): Promise<void> {
    if (this.busy) return
    if (!this.date) {
      this.error = `Choose a study day before adding this ${this.label.toLocaleLowerCase()}.`
      return
    }
    if (this.taskMode && !this.taskName.trim()) {
      this.error = 'Enter a name for this study task.'
      return
    }
    this.busy = true
    this.error = ''
    try {
      const tracker = await loadStudyTracker(this.store, this.user)
      const task = {
        id: `quiz-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        date: this.date,
        text: this.taskMode ? this.taskName.trim() : `Complete ${this.label}: ${this.activityName}`,
        completed: false,
        ...(this.taskMode && this.subject.trim() ? { subject: this.subject.trim() } : {}),
        ...(this.taskMode && this.reminderTime ? { reminderTime: this.reminderTime } : {}),
        resource: this.resource
      }

      await saveStudyTracker(this.store, this.user, tracker, [...tracker.tasks, task])
      this.onSaved?.()
      this.close()
    } catch (error) {
      this.error = error instanceof Error ? error.message : `Unable to add this ${this.label.toLocaleLowerCase()} to your Study Planner.`
    } finally {
      this.busy = false
    }
  }

  private get activityName (): string {
    return this.activityTitle ?? this.entry?.title ?? 'Activity'
  }

  private get label (): string {
    return this.activityLabel ?? 'quiz'
  }

  private get resource (): NamedNode | undefined {
    return this.activityResource ?? this.entry?.subject
  }

  protected render () {
    return html`
      <solid-ui-dialog>
        <solid-ui-dialog-header slot="header">
          <h1>${this.taskMode ? 'Add a study task' : `Add ${this.label} to Study Planner`}</h1>
          <solid-ui-button variant="ghost" aria-label="Close add to Study Planner dialog"
            ?disabled=${this.busy} @click=${() => this.close()}>
            <icon-lucide-x slot="icon"></icon-lucide-x>
          </solid-ui-button>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          <div class="study-planner-dialog-intro">
            <icon-lucide-calendar-plus aria-hidden="true"></icon-lucide-calendar-plus>
            <div>
              ${this.taskMode
                ? html`<p>Pick one small thing to work on.</p>`
                : html`
                  <strong>${this.activityName}</strong>
                  <p>Choose the day you want this ${this.label.toLocaleLowerCase()} on your study list.</p>
                `}
            </div>
          </div>
          ${this.taskMode
            ? html`
              <label for="study-planner-task-name">Task name</label>
              <input id="study-planner-task-name" type="text" .value=${this.taskName} ?disabled=${this.busy}
                autofocus
                placeholder="e.g. Review my science cards"
                @input=${(event: Event) => { this.taskName = (event.currentTarget as HTMLInputElement).value }}>
              <label for="study-planner-task-subject">Subject</label>
              <input id="study-planner-task-subject" type="text" .value=${this.subject} ?disabled=${this.busy}
                placeholder="Choose or type a subject" list="study-planner-subject-options"
                @input=${(event: Event) => { this.subject = (event.currentTarget as HTMLInputElement).value }}>
              <datalist id="study-planner-subject-options">
                <option value="English"></option>
                <option value="Maths"></option>
                <option value="Science"></option>
              </datalist>
              <div class="study-planner-task-fields">
                <div>
                  <label for="study-planner-task-date">Planned date</label>
                  <input id="study-planner-task-date" type="date" .value=${this.date} ?disabled=${this.busy}
                    @change=${(event: Event) => { this.date = (event.currentTarget as HTMLInputElement).value }}>
                </div>
                <div>
                  <label for="study-planner-task-reminder">Reminder time</label>
                  <input id="study-planner-task-reminder" type="time" .value=${this.reminderTime} ?disabled=${this.busy}
                    @change=${(event: Event) => { this.reminderTime = (event.currentTarget as HTMLInputElement).value }}>
                </div>
              </div>
              <p class="study-planner-reminder-help">Reminders appear in this planner only. No alerts are sent.</p>
            `
            : nothing}
          ${this.taskMode ? nothing : html`<label for="study-planner-quiz-date">Study day</label>`}
          ${this.taskMode ? nothing : html`<input id="study-planner-quiz-date" type="date" .value=${this.date} ?disabled=${this.busy}
            @change=${(event: Event) => { this.date = (event.currentTarget as HTMLInputElement).value }}>
          `}
          ${this.error ? html`<p class="study-planner-dialog-error" role="alert">${this.error}</p>` : nothing}
        </solid-ui-dialog-content>
        <solid-ui-dialog-footer>
          <solid-ui-button variant="secondary" ?disabled=${this.busy} @click=${() => this.close()}>Cancel</solid-ui-button>
          <solid-ui-button variant="primary" ?disabled=${this.busy || (this.taskMode && !this.taskName.trim())} @click=${() => { void this.save() }}>
            ${this.busy ? 'Adding…' : this.taskMode ? 'Add task' : 'Add to Study Planner'}
          </solid-ui-button>
        </solid-ui-dialog-footer>
      </solid-ui-dialog>
    `
  }
}

customElements.define('study-planner-add-dialog', StudyPlannerAddDialog)
