import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, showDialog, WebComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import type { EnglishPracticeType } from '../../../service/englishPracticePersistence'
import { englishPracticeDraftResource } from '../../../service/englishPracticePersistence'
import { englishParagraphPrompts } from '../../../data/englishParagraphPrompts'
import { englishEssayPrompts } from '../../../data/englishEssayPrompts'
import StudyPlannerAddDialog from '../study-planner/StudyPlannerAddDialog'
import styles from './QuestionaireEnglishAssignments.styles.css'

import 'solid-ui/components/button'
import 'solid-ui/components/combobox'
import 'solid-ui/components/combobox-option'
import '~icons/lucide/calendar-plus'
import '~icons/lucide/pen-line'
import '~icons/lucide/file-text'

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

  private customPrompt = ''
  private showCustomPrompt = false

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

  private createCustomPrompt (): void {
    const prompt = this.customPrompt.trim()
    if (!prompt) return
    this.assign({
      id: this.practiceType === 'paragraph' ? 'custom-paragraph' : 'custom',
      prompt,
      category: 'Custom',
      suggestedWordRange: this.practiceType === 'paragraph' ? '1 paragraph' : 'Essay'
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
        <label>
          Writing type
          <solid-ui-combobox .value=${this.practiceType} @change=${this.onPracticeTypeChange}>
            <solid-ui-combobox-option value="paragraph">Paragraph</solid-ui-combobox-option>
            <solid-ui-combobox-option value="essay">Essay</solid-ui-combobox-option>
          </solid-ui-combobox>
        </label>
        <button type="button" @click=${() => { this.showCustomPrompt = !this.showCustomPrompt; this.requestUpdate() }}>
          <icon-lucide-pen-line aria-hidden="true"></icon-lucide-pen-line>
          Create your own ${this.label} question
        </button>
        ${this.showCustomPrompt ? html`
          <div class="questionaire-english-custom-assignment">
            <label>
              ${this.label === 'paragraph' ? 'Paragraph question' : 'Essay question'}
              <textarea rows="3" .value=${this.customPrompt}
                @input=${(event: Event) => { this.customPrompt = (event.target as HTMLTextAreaElement).value }}></textarea>
            </label>
            <button type="button" ?disabled=${!this.customPrompt.trim()} @click=${this.createCustomPrompt}>
              <icon-lucide-calendar-plus aria-hidden="true"></icon-lucide-calendar-plus>
              Assign custom question
            </button>
          </div>
        ` : nothing}
        <div class="questionaire-english-assignment-list">
          ${this.prompts.map(prompt => html`
            <article class="questionaire-english-assignment-card">
              <div>
                <span>${prompt.category}</span>
                <h2>${prompt.prompt}</h2>
                <small>${prompt.suggestedWordRange}</small>
              </div>
              <button type="button" aria-label="Assign ${this.label} question"
                title="Assign question" @click=${() => this.assign(prompt)}>
                <icon-lucide-calendar-plus aria-hidden="true"></icon-lucide-calendar-plus>
              </button>
            </article>
          `)}
        </div>
      </section>
    `
  }
}
