import { html, nothing } from 'lit'
import { property, state } from 'lit/decorators.js'
import { DialogComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import type { ComboboxOptionData } from 'solid-ui/components/combobox'
import type { QuestionnaireEntry } from '../../../standalone/library'
import { loadStudyTracker, saveStudyTracker, type StudyTrackerData } from '../../../service/studyTrackerPersistence'
import { sendStudyTaskAssignment, type StudyTaskAssignmentProgress } from '../../../service/studyTaskNotifications'
import styles from './StudyPlannerAddDialog.styles.css'

import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-footer'
import 'solid-ui/components/button'
import 'solid-ui/components/combobox'
import 'solid-ui/components/input'
import 'solid-ui/components/people-picker'
import '~icons/lucide/x'
import '~icons/lucide/calendar-plus'
import '~icons/lucide/flask-conical'
import '~icons/lucide/newspaper'
import '~icons/lucide/square-pi'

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
  activityResources?: NamedNode[]
  createActivityResource?: () => Promise<NamedNode>
  activityLabel?: string
  store!: LiveStore
  user!: NamedNode
  onSaved?: (data: StudyTrackerData) => void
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

  @state()
  private accessor status = ''

  private readonly subjectOptionsProvider = async (query: string): Promise<ComboboxOptionData[]> => {
    const options: ComboboxOptionData[] = [
      {
        value: 'English',
        label: 'English',
        icon: html`<icon-lucide-newspaper aria-hidden="true"></icon-lucide-newspaper>`
      },
      {
        value: 'Maths',
        label: 'Maths',
        icon: html`<icon-lucide-square-pi aria-hidden="true"></icon-lucide-square-pi>`
      },
      {
        value: 'Science',
        label: 'Science',
        icon: html`<icon-lucide-flask-conical aria-hidden="true"></icon-lucide-flask-conical>`
      }
    ]
    const normalizedQuery = query.trim().toLocaleLowerCase()
    return normalizedQuery
      ? options.filter(option => option.label.toLocaleLowerCase().includes(normalizedQuery))
      : options
  }

  @state()
  private accessor recipientUri = ''

  @state()
  private accessor recipientLabel = 'Me'

  @state()
  private accessor recipientIsGroup = false

  connectedCallback (): void {
    super.connectedCallback()
    if (this.initialDate) this.date = this.initialDate
    this.recipientUri = this.user?.uri ?? ''
    if (!this.taskMode) this.taskName = this.activityName
  }

  protected firstUpdated (): void {
    const nativeDialog = this.renderRoot
      .querySelector('solid-ui-dialog')
      ?.shadowRoot
      ?.querySelector<HTMLDialogElement>('dialog')
    if (!nativeDialog) return
    nativeDialog.style.boxSizing = 'border-box'
    nativeDialog.style.width = 'min(760px, calc(100vw - 32px))'
    nativeDialog.style.maxWidth = 'calc(100vw - 32px)'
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
    this.status = ''
    try {
      const assignedRecipientUri = this.recipientUri || this.user.uri
      const createdResource = this.resource ?? (this.createActivityResource ? await this.createActivityResource() : undefined)
      const activityResources = [createdResource, ...(this.activityResources ?? [])]
        .filter((resource): resource is NamedNode => resource !== undefined)
      const assignment = {
        title: this.taskName.trim() || this.activityName || `Complete ${this.label}`,
        subject: this.subject.trim() || undefined,
        date: this.date,
        resource: createdResource,
        resources: activityResources
      }
      if (!this.taskMode && assignedRecipientUri !== this.user.uri) {
        await sendStudyTaskAssignment(
          this.store,
          this.user,
          this.store.sym(assignedRecipientUri),
          this.recipientIsGroup,
          assignment,
          { onProgress: progress => { this.status = this.assignmentProgressMessage(progress) } }
        )
        this.status = 'Task sent and access was granted for all study resources.'
        return
      }
      const tracker = await loadStudyTracker(this.store, this.user)
      const task = {
        id: `quiz-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        date: this.date,
        text: this.taskMode ? this.taskName.trim() : `Complete ${this.label}: ${this.activityName}`,
        completed: false,
        ...(assignment.subject ? { subject: assignment.subject } : {}),
        ...(this.reminderTime ? { reminderTime: this.reminderTime } : {}),
        resource: createdResource
      }

      const savedTracker = await saveStudyTracker(this.store, this.user, tracker, [...tracker.tasks, task])
      this.onSaved?.(savedTracker)
      this.close()
    } catch (error) {
      this.status = ''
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

  private assignmentProgressMessage (progress: StudyTaskAssignmentProgress): string {
    const resourceLabel = progress.resourceLabel ||
      progress.resource?.uri.split('/').pop() ||
      'study resource'
    if (progress.phase === 'granting-resource') {
      return `Granting access to resource ${progress.current} of ${progress.total}: ${resourceLabel}…`
    }
    if (progress.phase === 'resource-granted') {
      return `Access granted for ${resourceLabel} (${progress.current} of ${progress.total}).`
    }
    if (progress.phase === 'sending-notification') {
      return 'All resource access is granted. Sending the task notification…'
    }
    if (progress.phase === 'loading-recipient') {
      return 'Access is ready. Loading the recipient profile to find their inbox…'
    }
    if (progress.phase === 'checking-inbox') {
      return 'Preparing the recipient inbox notification…'
    }
    if (progress.phase === 'completed') {
      return 'Task sent and access was granted for all study resources.'
    }
    return progress.error ? `Assignment failed: ${progress.error}` : 'Assignment failed while granting resource access.'
  }

  private onRecipientSelected (event: Event): void {
    const detail = (event as CustomEvent<{ option?: { value?: unknown, label?: string }, metadata?: { sources?: string[] } }>).detail
    const value = typeof detail?.option?.value === 'string' ? detail.option.value : ''
    if (!value) return
    this.recipientUri = value
    this.recipientLabel = detail.option?.label || value
    this.recipientIsGroup = detail.metadata?.sources?.includes('groups') ?? false
  }

  private renderRecipientPicker () {
    if (typeof HTMLElement.prototype.attachInternals !== 'function') return nothing
    return html`
      <solid-ui-people-picker id="study-planner-task-recipient"
        .directorySources=${['friends', 'contacts', 'groups']}
        .value=${this.recipientLabel}
        label="Search contacts, friends, or groups"
        placeholder="Search contacts, friends, or groups"
        ?disabled=${this.busy}
        @person-selected=${this.onRecipientSelected}></solid-ui-people-picker>
    `
  }

  private renderPlannerInput (
    id: string,
    label: string,
    type: string,
    value: string,
    placeholder: string,
    onInput: (event: Event) => void
  ) {
    if (typeof HTMLElement.prototype.attachInternals !== 'function') {
      return html`
        <label for=${id}>${label}</label>
        <input id=${id} type=${type} .value=${value} placeholder=${placeholder} ?disabled=${this.busy}
          @input=${onInput} @change=${onInput}>
      `
    }

    return html`
      <solid-ui-input id=${id} label=${label} type=${type} .value=${value}
        placeholder=${placeholder} ?disabled=${this.busy} @input=${onInput} @change=${onInput}></solid-ui-input>
    `
  }

  private renderTaskNameInput () {
    return html`
      <label for="study-planner-task-name">Task name</label>
      <textarea id="study-planner-task-name" rows="2" .value=${this.taskName || this.activityName}
        autofocus placeholder="e.g. Review my science cards" ?disabled=${this.busy}
        @input=${(event: Event) => { this.taskName = (event.currentTarget as HTMLTextAreaElement).value }}></textarea>
    `
  }

  private renderSubjectInput () {
    const onInput = (event: Event): void => {
      this.subject = (event.currentTarget as HTMLInputElement).value
    }
    if (typeof HTMLElement.prototype.attachInternals !== 'function') {
      return html`
        <label for="study-planner-task-subject">Subject</label>
        <input id="study-planner-task-subject" type="text" .value=${this.subject}
          placeholder="Choose or type a subject" list="study-planner-subject-options"
          ?disabled=${this.busy} @input=${onInput}>
        <datalist id="study-planner-subject-options">
          <option value="English"></option>
          <option value="Maths"></option>
          <option value="Science"></option>
        </datalist>
      `
    }
    return html`
      <solid-ui-combobox id="study-planner-task-subject" label="Subject" .value=${this.subject}
        placeholder="Choose or type a subject" ?disabled=${this.busy}
        .asyncOptionsProvider=${this.subjectOptionsProvider}
        @input=${onInput}
        @change=${(event: CustomEvent<{ option: { value: unknown } }>) => {
          this.subject = String(event.detail.option.value)
        }}></solid-ui-combobox>
    `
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
          ${html`
              ${this.renderTaskNameInput()}
              ${this.renderSubjectInput()}
              ${!this.taskMode ? html`
                <div class="study-planner-recipient">
                  <span class="study-planner-field-label">Assign to</span>
                  ${this.renderRecipientPicker()}
                </div>
              ` : nothing}
              <div class="study-planner-task-fields">
                <div>
                  ${this.renderPlannerInput(
                    this.taskMode ? 'study-planner-task-date' : 'study-planner-quiz-date',
                    this.taskMode ? 'Planned date' : 'Study day', 'date', this.date, '',
                    (event: Event) => { this.date = (event.currentTarget as HTMLInputElement).value }
                  )}
                </div>
                <div>
                  ${this.renderPlannerInput(
                    'study-planner-task-reminder', 'Reminder time', 'time', this.reminderTime, '',
                    (event: Event) => { this.reminderTime = (event.currentTarget as HTMLInputElement).value }
                  )}
                </div>
              </div>
            `}
            ${this.busy && !this.taskMode && this.recipientUri !== this.user.uri
              ? html`<p class="study-planner-dialog-status" role="status">${this.status || 'Preparing access and sending the task. This may take a little while…'}</p>`
              : nothing}
            ${this.status && !this.busy ? html`<p class="study-planner-dialog-status" role="status">${this.status}</p>` : nothing}
          ${this.error ? html`<p class="study-planner-dialog-error" role="alert">${this.error}</p>` : nothing}
        </solid-ui-dialog-content>
        <solid-ui-dialog-footer>
          <solid-ui-button variant="secondary" ?disabled=${this.busy} @click=${() => this.close()}>Cancel</solid-ui-button>
          <solid-ui-button variant="primary" ?disabled=${this.busy || (this.taskMode && !this.taskName.trim())} @click=${() => { void this.save() }}>
            ${this.busy
              ? !this.taskMode && this.recipientUri !== this.user.uri ? 'Sending…' : 'Adding…'
              : !this.taskMode && this.recipientUri !== this.user.uri ? 'Send task' : this.taskMode ? 'Add task' : 'Add to Study Planner'}
          </solid-ui-button>
        </solid-ui-dialog-footer>
      </solid-ui-dialog>
    `
  }
}

customElements.define('study-planner-add-dialog', StudyPlannerAddDialog)
