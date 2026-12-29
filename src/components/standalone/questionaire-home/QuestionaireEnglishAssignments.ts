import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, showDialog, WebComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import type { EnglishPracticeType, WritingPracticeEntry } from '../../../service/englishPracticePersistence'
import 'solid-ui/components/spinner'
import { englishPracticeDraftResource } from '../../../service/englishPracticePersistence'
import { englishParagraphPrompts } from '../../../data/englishParagraphPrompts'
import { englishEssayPrompts } from '../../../data/englishEssayPrompts'
import StudyPlannerAddDialog from '../study-planner/StudyPlannerAddDialog'
import styles from './QuestionaireEnglishAssignments.styles.css'

import 'solid-ui/components/button'
import 'solid-ui/components/combobox'
import 'solid-ui/components/combobox-option'
import '~icons/lucide/calendar-plus'
import '~icons/lucide/plus'
import '~icons/lucide/pencil'

type Prompt = {
  id: string
  prompt: string
  category: string
  suggestedWordRange: string
}

@customElement('questionaire-english-assignments')
export default class QuestionaireEnglishAssignments extends WebComponent {
  static styles = styles

  @property({ type: String })
  accessor practiceType: EnglishPracticeType = 'paragraph'

  @property({ attribute: false })
  accessor store: LiveStore | undefined

  @property({ attribute: false })
  accessor user: NamedNode | undefined

  @property({ type: String })
  accessor workspaceUrl = ''

  @property({ attribute: false })
  accessor entries: WritingPracticeEntry[] = []

  @property({ type: Boolean })
  accessor loading = false

  private get prompts (): Prompt[] {
    return this.practiceType === 'paragraph' ? englishParagraphPrompts : englishEssayPrompts
  }

  private get label (): string {
    return this.practiceType === 'paragraph' ? 'paragraph' : 'essay'
  }

  private assign (prompt: Prompt): void {
    if (!this.store || !this.user) return
    if (!this.workspaceUrl) {
      this.dispatchEvent(new CustomEvent('questionaire-home-create-workspace', {
        bubbles: true,
        composed: true
      }))
      return
    }
    const promptId = prompt.id
    const resource = englishPracticeDraftResource(this.workspaceUrl, this.practiceType, promptId)
    showDialog(StudyPlannerAddDialog, {
      props: {
        taskMode: true,
        entry: { title: prompt.prompt, description: '', subject: resource, kind: 'quiz', questionCount: 0, indexes: { public: false, private: false } },
        activityTitle: prompt.prompt,
        activityLabel: `${this.label} assignment`,
        activityResource: resource,
        store: this.store,
        user: this.user
      }
    })
  }

  private openPracticeCreator (): void {
    this.dispatchEvent(new CustomEvent('questionaire-home-create-writing-practice', {
      bubbles: true,
      composed: true,
      detail: { practiceType: this.practiceType }
    }))
  }

  private editEntry (entry: WritingPracticeEntry): void {
    this.dispatchEvent(new CustomEvent('questionaire-home-edit-writing-practice', {
      bubbles: true,
      composed: true,
      detail: {
        practiceType: entry.practiceType,
        title: entry.title,
        prompt: entry.prompt,
        resource: entry.resource
      }
    }))
  }

  private assignEntry (entry: WritingPracticeEntry): void {
    if (!this.store || !this.user) return
    const folderUrl = entry.resource.uri.replace(/index\.ttl$/, '')
    const promptId = entry.practiceType === 'paragraph' ? 'custom-paragraph' : 'custom'
    const resource = englishPracticeDraftResource(folderUrl, entry.practiceType, promptId)
    showDialog(StudyPlannerAddDialog, {
      props: {
        taskMode: true,
        entry: {
          title: entry.prompt ?? entry.title,
          description: entry.prompt ?? '',
          subject: resource,
          kind: 'quiz',
          questionCount: 0,
          indexes: { public: false, private: false }
        },
        activityTitle: entry.prompt ?? entry.title,
        activityLabel: `${entry.practiceType === 'paragraph' ? 'Paragraph' : 'Essay'} assignment`,
        activityResource: resource,
        store: this.store,
        user: this.user
      }
    })
  }

  private onPracticeTypeChange (event: Event): void {
    const value = (event.target as HTMLInputElement).value
    if (value === 'paragraph' || value === 'essay') this.practiceType = value
  }

  render () {
    return html`
      <section class="questionaire-english-assignments" aria-labelledby="questionaire-english-assignments-heading">
        <span class="questionaire-home-kicker">English</span>
        <h1 id="questionaire-english-assignments-heading">Writing assignments</h1>
        <p>Choose a paragraph or essay question, then assign it to a contact.</p>
        <div class="questionaire-english-create-row">
          <label>
            Writing type
            <solid-ui-combobox .value=${this.practiceType} @change=${this.onPracticeTypeChange}>
              <solid-ui-combobox-option value="paragraph">Paragraph</solid-ui-combobox-option>
              <solid-ui-combobox-option value="essay">Essay</solid-ui-combobox-option>
            </solid-ui-combobox>
          </label>
          <solid-ui-button variant="primary" @click=${this.openPracticeCreator}>
            <icon-lucide-plus slot="left-icon" aria-hidden="true"></icon-lucide-plus>
            Create
          </solid-ui-button>
        </div>
        ${this.loading ? html`
          <div class="questionaire-english-assignments-loading" role="status">
            <solid-ui-spinner aria-hidden="true"></solid-ui-spinner>
            <p>Loading your created questions…</p>
          </div>
        ` : this.entries.length ? html`
          <section aria-labelledby="created-writing-questions-heading">
            <h2 id="created-writing-questions-heading">My created questions</h2>
            <p>Edit a question you have already created or assign it to someone.</p>
            <div class="questionaire-english-assignment-list">
              ${this.entries.map(entry => html`
                <article class="questionaire-english-assignment-card">
                  <div>
                    <span>${entry.practiceType === 'paragraph' ? 'Paragraph' : 'Essay'}</span>
                    <h2>${entry.prompt ?? entry.title}</h2>
                    ${entry.prompt && entry.prompt !== entry.title ? html`<p>${entry.title}</p>` : nothing}
                    <small>Created question</small>
                  </div>
                  <div class="questionaire-english-assignment-actions">
                    <solid-ui-button variant="secondary" aria-label="Edit ${entry.title}"
                      title="Edit question" @click=${() => this.editEntry(entry)}>
                      <icon-lucide-pencil slot="icon" aria-hidden="true"></icon-lucide-pencil>
                    </solid-ui-button>
                    <solid-ui-button variant="secondary" aria-label="Assign ${entry.title}"
                      title="Assign question" @click=${() => this.assignEntry(entry)}>
                      <icon-lucide-calendar-plus slot="icon" aria-hidden="true"></icon-lucide-calendar-plus>
                    </solid-ui-button>
                  </div>
                </article>
              `)}
            </div>
          </section>
        ` : nothing}
        <section aria-labelledby="writing-question-ideas-heading">
          <h2 id="writing-question-ideas-heading">Question ideas</h2>
          <p>These are ideas you can use for independent practice or assign as-is.</p>
          <div class="questionaire-english-assignment-list">
          ${this.prompts.map(prompt => html`
            <article class="questionaire-english-assignment-card">
              <div>
                <span>${prompt.category}</span>
                <h2>${prompt.prompt}</h2>
                <small>${prompt.suggestedWordRange}</small>
              </div>
              <solid-ui-button variant="secondary" aria-label="Assign ${this.label} question"
                title="Assign question" @click=${() => this.assign(prompt)}>
                <icon-lucide-calendar-plus slot="icon" aria-hidden="true"></icon-lucide-calendar-plus>
              </solid-ui-button>
            </article>
          `)}
          </div>
        </section>
      </section>
    `
  }
}
