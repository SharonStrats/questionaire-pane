import { html } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import styles from './SentenceWorkshopPractice.styles.css'
import type { SentenceWorkshopCompletedDetail } from './SentenceWorkshop'

import './SentenceWorkshop'
import '~icons/lucide/arrow-left'
import '~icons/lucide/check'
import '~icons/lucide/list-checks'
import '~icons/lucide/pen-line'

const sampleParagraph = 'A clear topic sentence helps the reader understand the main idea of a paragraph. Each supporting sentence should develop that idea with precise evidence. A strong conclusion then connects the evidence back to the argument.'

@customElement('questionaire-standalone-sentence-workshop')
export default class SentenceWorkshopPractice extends WebComponent {
  static styles = styles

  @property({ type: String })
  accessor endpoint = ''

  @property({ type: Number })
  accessor grade = 10

  @state()
  private accessor paragraph = ''

  @state()
  private accessor workshopOpen = false

  @state()
  private accessor completedParagraph = ''

  private updateParagraph (event: Event): void {
    this.paragraph = (event.target as HTMLTextAreaElement).value
  }

  private useSample (): void {
    this.paragraph = sampleParagraph
  }

  private startWorkshop (): void {
    if (this.paragraph.trim()) this.workshopOpen = true
  }

  private resetWorkshop (): void {
    this.workshopOpen = false
    this.completedParagraph = ''
  }

  private returnHome (): void {
    this.dispatchEvent(new CustomEvent('questionaire-standalone-home', {
      bubbles: true,
      composed: true
    }))
  }

  private handleCompleted (event: CustomEvent<SentenceWorkshopCompletedDetail>): void {
    this.completedParagraph = event.detail.paragraph
    this.workshopOpen = false
  }

  render () {
    if (this.workshopOpen) {
      return html`
        <section class="sentence-workshop-practice sentence-workshop-practice--active">
          <button type="button" class="sentence-workshop-practice-back" @click=${this.resetWorkshop}>
            <icon-lucide-arrow-left aria-hidden="true"></icon-lucide-arrow-left>
            Back to paragraph
          </button>
          <questionaire-sentence-workshop
            .endpoint=${this.endpoint}
            .paragraph=${this.paragraph}
            .assignment=${'Improve each sentence so that your paragraph is clear, accurate, and effective.'}
            .grade=${this.grade}
            @questionaire-sentence-workshop-completed=${this.handleCompleted}
          ></questionaire-sentence-workshop>
        </section>
      `
    }

    return html`
      <section class="sentence-workshop-practice">
        <button type="button" class="sentence-workshop-practice-back" @click=${this.returnHome}>
          <icon-lucide-arrow-left aria-hidden="true"></icon-lucide-arrow-left>
          My Learning
        </button>
        <header class="sentence-workshop-practice-header">
          <div>
            <span class="sentence-workshop-practice-kicker">
              <icon-lucide-pen-line aria-hidden="true"></icon-lucide-pen-line>
              English Practice
            </span>
            <h1>Sentence Workshop</h1>
            <p>Improve your writing, one sentence at a time.</p>
          </div>
          <div class="sentence-workshop-practice-illustration" aria-hidden="true">
            <icon-lucide-pen-line></icon-lucide-pen-line>
          </div>
        </header>

        ${this.completedParagraph ? html`
          <section class="sentence-workshop-practice-complete" aria-labelledby="sentence-workshop-complete-heading">
            <span class="sentence-workshop-practice-complete-icon"><icon-lucide-check aria-hidden="true"></icon-lucide-check></span>
            <div>
              <h2 id="sentence-workshop-complete-heading">Your revised paragraph</h2>
              <p>${this.completedParagraph}</p>
            </div>
            <button type="button" class="sentence-workshop-practice-primary" @click=${this.resetWorkshop}>
              Work on another paragraph
            </button>
          </section>
        ` : html`
          <div class="sentence-workshop-practice-grid">
            <section class="sentence-workshop-practice-card" aria-labelledby="sentence-workshop-start-heading">
              <h2 id="sentence-workshop-start-heading">Start with your paragraph</h2>
              <p>Paste or write a paragraph. Then look at each sentence, get a hint if you need one, and try your own rewrite.</p>
              <label for="sentence-workshop-paragraph">Your paragraph</label>
              <textarea id="sentence-workshop-paragraph" .value=${this.paragraph}
                placeholder="Start with a clear topic sentence…" @input=${this.updateParagraph}></textarea>
              <div class="sentence-workshop-practice-actions">
                <button type="button" class="sentence-workshop-practice-primary"
                  ?disabled=${!this.paragraph.trim()} @click=${this.startWorkshop}>
                  <icon-lucide-list-checks aria-hidden="true"></icon-lucide-list-checks>
                  Analyse sentences
                </button>
                <button type="button" class="sentence-workshop-practice-secondary" @click=${this.useSample}>
                  Try a sample
                </button>
              </div>
            </section>
            <aside class="sentence-workshop-practice-card sentence-workshop-practice-card--guide"
              aria-labelledby="sentence-workshop-guide-heading">
              <h2 id="sentence-workshop-guide-heading">What you’ll practise</h2>
              <ul>
                <li><icon-lucide-check aria-hidden="true"></icon-lucide-check>Build complete sentences</li>
                <li><icon-lucide-check aria-hidden="true"></icon-lucide-check>Connect clauses and avoid run-ons</li>
                <li><icon-lucide-check aria-hidden="true"></icon-lucide-check>Use punctuation and quotations accurately</li>
                <li><icon-lucide-check aria-hidden="true"></icon-lucide-check>Write with clarity and variety</li>
              </ul>
            </aside>
          </div>
        `}
      </section>
    `
  }
}
