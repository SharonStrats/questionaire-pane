import { html } from 'lit'
import { consume } from '@lit/context'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import { type NamedNode } from 'rdflib'
import styles from './TrueFalse.styles.css'
import { questionaireContext, type QuestionaireContext } from '../../../context'
import { readQuestionValue } from '../../../service/questionAccessors'
import { renderFormattedText } from '../../shared/formatting'

type AnswerValue = string | null

@customElement('questionaire-pane-take-question-true-false')
export default class QuestionairePaneTakeQuestionTrueFalse extends WebComponent {
  static styles = styles

  @consume({ context: questionaireContext, subscribe: true })
  accessor questionaire: QuestionaireContext = undefined as unknown as QuestionaireContext

  @property({ attribute: false })
  accessor question: NamedNode | null = null

  @property({ attribute: false })
  accessor answer: AnswerValue = null

  @state()
  private accessor draftAnswer: AnswerValue = null

  @state()
  private accessor loadedQuestionUri: string | null = null

  private getStore () {
    return this.questionaire?.store ?? null
  }

  private getQuestionTitle () {
    const store = this.getStore()
    const question = this.question
    if (!store || !question) {
      return ''
    }

    return readQuestionValue(store, question, 'title')
  }

  protected willUpdate () {
    const question = this.question
    if (!question || this.loadedQuestionUri === question.uri) {
      return
    }

    this.draftAnswer = this.answer
    this.loadedQuestionUri = question.uri
  }

  private syncAnswer (nextAnswer: AnswerValue) {
    this.draftAnswer = nextAnswer
    const question = this.question
    if (!question) {
      return
    }

    this.dispatchEvent(new CustomEvent('questionaire-answer-changed', {
      bubbles: true,
      composed: true,
      detail: { questionUri: question.uri, answer: nextAnswer }
    }))
  }

  render() {
    const title = this.getQuestionTitle()
    const selected = this.draftAnswer

    return html`
      <section class="questionaire-pane-take-question-true-false">
        <div class="questionaire-pane-take-question-true-false-type">True / False</div>
        <h2 class="questionaire-pane-take-question-true-false-title">${renderFormattedText(title || 'Untitled question')}</h2>
        <div class="questionaire-pane-take-question-true-false-options">
          <button
            class="questionaire-pane-take-question-true-false-option ${selected === 'true' ? 'questionaire-pane-take-question-true-false-option--selected' : ''}"
            type="button"
            @click=${() => this.syncAnswer('true')}
          >
            <span class="questionaire-pane-take-question-true-false-option-icon" aria-hidden="true">✓</span>
            <span class="questionaire-pane-take-question-true-false-option-label">True</span>
          </button>
          <button
            class="questionaire-pane-take-question-true-false-option ${selected === 'false' ? 'questionaire-pane-take-question-true-false-option--selected' : ''}"
            type="button"
            @click=${() => this.syncAnswer('false')}
          >
            <span class="questionaire-pane-take-question-true-false-option-icon questionaire-pane-take-question-true-false-option-icon--false" aria-hidden="true">×</span>
            <span class="questionaire-pane-take-question-true-false-option-label">False</span>
          </button>
        </div>
      </section>
    `
  }
}
