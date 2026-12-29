import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { EnglishPracticeAttempt, WritingPracticeEntry } from '../../../service/englishPracticePersistence'
import 'solid-ui/components/spinner'

import '~icons/lucide/file-text'
import '~icons/lucide/pen-line'
import '~icons/lucide/square-pen'

@customElement('questionaire-writing-practice')
export default class QuestionaireWritingPractice extends WebComponent {
  @property({ type: String })
  accessor workspaceUrl = ''

  @property({ attribute: false })
  accessor entries: WritingPracticeEntry[] = []

  @property({ attribute: false })
  accessor attempts: EnglishPracticeAttempt[] = []

  @property({ type: Boolean })
  accessor loading = false

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchCreate (practiceType: 'paragraph' | 'essay'): void {
    this.dispatchEvent(new CustomEvent('questionaire-home-create-writing-practice', {
      bubbles: true,
      composed: true,
      detail: { practiceType }
    }))
  }

  private dispatchPractice (
    practiceType: 'paragraph' | 'essay',
    attempt?: EnglishPracticeAttempt,
    resource?: WritingPracticeEntry['resource']
  ): void {
    this.dispatchEvent(new CustomEvent('questionaire-home-open-english', {
      bubbles: true,
      composed: true,
      detail: attempt ?? { practiceType, resource }
    }))
  }

  private dispatchAttempts (): void {
    this.dispatchEvent(new CustomEvent('questionaire-home-open-english-attempts', {
      bubbles: true,
      composed: true
    }))
  }

  private renderEntries (practiceType: 'paragraph' | 'essay') {
    const entries = this.entries.filter(entry => entry.practiceType === practiceType)
    const attempts = this.attempts.filter(attempt => attempt.practiceType === practiceType)
    return entries.length || attempts.length ? html`
      <div class="questionaire-writing-practice-list">
        ${entries.map(entry => html`
          <article class="questionaire-writing-practice-card">
            <span class="questionaire-writing-practice-empty-icon">
              ${practiceType === 'paragraph'
                ? html`<icon-lucide-square-pen aria-hidden="true"></icon-lucide-square-pen>`
                : html`<icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text>`}
            </span>
            <div>
              <h3>${entry.title}</h3>
              <p>${practiceType === 'paragraph' ? 'Paragraph practice' : 'Essay practice'}</p>
            </div>
            <button type="button" class="questionaire-writing-practice-link"
              @click=${() => this.dispatchPractice(practiceType, undefined, entry.resource)}>Open</button>
          </article>
        `)}
        ${attempts.map(attempt => html`
          <article class="questionaire-writing-practice-card">
            <span class="questionaire-writing-practice-empty-icon">
              ${practiceType === 'paragraph'
                ? html`<icon-lucide-square-pen aria-hidden="true"></icon-lucide-square-pen>`
                : html`<icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text>`}
            </span>
            <div>
              <h3>${attempt.prompt}</h3>
              <p>${practiceType === 'paragraph' ? 'Paragraph attempt' : 'Essay attempt'} · ${new Date(attempt.createdAt).toLocaleDateString()}</p>
            </div>
            <button type="button" class="questionaire-writing-practice-link"
              @click=${() => this.dispatchPractice(practiceType, attempt)}>Open</button>
          </article>
        `)}
      </div>
    ` : html`
      <div class="questionaire-writing-practice-empty">
        <span class="questionaire-writing-practice-empty-icon">
          ${practiceType === 'paragraph'
            ? html`<icon-lucide-square-pen aria-hidden="true"></icon-lucide-square-pen>`
            : html`<icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text>`}
        </span>
        <div>
          <h3>No ${practiceType} practice added yet</h3>
          <p>Your saved and assigned ${practiceType} practice will appear here.</p>
        </div>
        <button type="button" class="questionaire-writing-practice-link"
          @click=${() => this.dispatchPractice(practiceType)}>
          Practise ${practiceType === 'paragraph' ? 'a paragraph' : 'an essay'}
        </button>
      </div>
    `
  }

  render () {
    return html`
      <section class="questionaire-writing-practice">
        <div class="questionaire-writing-practice-heading">
          <span class="questionaire-home-kicker">Your learning space</span>
          <h1>My Writing Practice</h1>
          <p>Practise paragraph and essay writing, or complete writing assigned to you.</p>
          <div class="questionaire-writing-practice-actions">
            <button type="button" class="questionaire-home-button"
              @click=${this.dispatchAttempts}>
              <icon-lucide-pen-line aria-hidden="true"></icon-lucide-pen-line>
              My English attempts
            </button>
            <button type="button" class="questionaire-home-button questionaire-home-button--primary"
              @click=${() => this.dispatchCreate('paragraph')}>
              <icon-lucide-square-pen aria-hidden="true"></icon-lucide-square-pen>
              Create Paragraph
            </button>
            <button type="button" class="questionaire-home-button questionaire-home-button--primary"
              @click=${() => this.dispatchCreate('essay')}>
              <icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text>
              Create Essay
            </button>
          </div>
        </div>
        ${this.loading ? html`
          <div class="questionaire-writing-practice-loading" role="status">
            <solid-ui-spinner aria-hidden="true"></solid-ui-spinner>
            <p>Loading your writing practice…</p>
          </div>
        ` : nothing}
        ${(['paragraph', 'essay'] as const).map(practiceType => html`
          <section class="questionaire-writing-practice-group"
            aria-labelledby="${practiceType}-practice-heading">
            <span class="questionaire-home-kicker">${practiceType === 'paragraph' ? 'Ready when you are' : 'Build your argument'}</span>
            <h2 id="${practiceType}-practice-heading">${practiceType === 'paragraph' ? 'Paragraph Practice' : 'Essay Practice'}</h2>
            <p>Choose a prompt for independent practice or open an assigned ${practiceType}.</p>
            ${this.renderEntries(practiceType)}
          </section>
        `)}
      </section>
    `
  }
}
