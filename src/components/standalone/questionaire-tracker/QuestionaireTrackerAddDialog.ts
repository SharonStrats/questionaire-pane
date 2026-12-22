import { html, nothing } from 'lit'
import { state } from 'lit/decorators.js'
import { DialogComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import type { QuestionnaireEntry } from '../../../standalone/library'
import { loadStudyTracker, saveStudyTracker } from '../../../service/studyTrackerPersistence'
import styles from './QuestionaireTrackerAddDialog.styles.css'

import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/button'
import '~icons/lucide/x'
import '~icons/lucide/calendar-plus'

function localDate (date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export default class QuestionaireTrackerAddDialog extends DialogComponent<void> {
  static styles = styles

  entry!: QuestionnaireEntry
  /** Optional activity fields used by non-questionnaire learning activities. */
  activityTitle?: string
  activityResource?: NamedNode
  activityLabel?: string
  store!: LiveStore
  user!: NamedNode
  onSaved?: () => void

  @state()
  private accessor date = localDate(new Date())

  @state()
  private accessor busy = false

  @state()
  private accessor error = ''

  private async save (): Promise<void> {
    if (this.busy) return
    if (!this.date) {
      this.error = `Choose a study day before adding this ${this.label.toLocaleLowerCase()}.`
      return
    }
    this.busy = true
    this.error = ''
    try {
      const tracker = await loadStudyTracker(this.store, this.user)
      const task = {
        id: `quiz-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        date: this.date,
        text: `Complete ${this.label}: ${this.activityName}`,
        completed: false,
        resource: this.resource
      }

      await saveStudyTracker(this.store, this.user, tracker, [...tracker.tasks, task])
      this.onSaved?.()
      this.close()
    } catch (error) {
      this.error = error instanceof Error ? error.message : `Unable to add this ${this.label.toLocaleLowerCase()} to your tracker.`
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
          <h1>Add ${this.label} to tracker</h1>
          <solid-ui-button variant="ghost" aria-label="Close add to tracker dialog"
            ?disabled=${this.busy} @click=${() => this.close()}>
            <icon-lucide-x slot="icon"></icon-lucide-x>
          </solid-ui-button>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          <div class="tracker-dialog-intro">
            <icon-lucide-calendar-plus aria-hidden="true"></icon-lucide-calendar-plus>
            <div>
              <strong>${this.activityName}</strong>
              <p>Choose the day you want this ${this.label.toLocaleLowerCase()} on your study list.</p>
            </div>
          </div>
          <label for="tracker-quiz-date">Study day</label>
          <input id="tracker-quiz-date" type="date" .value=${this.date} ?disabled=${this.busy}
            @change=${(event: Event) => { this.date = (event.currentTarget as HTMLInputElement).value }}>
          ${this.error ? html`<p class="tracker-dialog-error" role="alert">${this.error}</p>` : nothing}
          <div class="tracker-dialog-actions">
            <solid-ui-button variant="secondary" ?disabled=${this.busy} @click=${() => this.close()}>Cancel</solid-ui-button>
            <solid-ui-button variant="primary" ?disabled=${this.busy} @click=${() => { void this.save() }}>
              ${this.busy ? 'Adding…' : 'Add to tracker'}
            </solid-ui-button>
          </div>
        </solid-ui-dialog-content>
      </solid-ui-dialog>
    `
  }
}

customElements.define('questionaire-tracker-add-dialog', QuestionaireTrackerAddDialog)
