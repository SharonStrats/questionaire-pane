import { html, type PropertyValues } from 'lit'
import { consume } from '@lit/context'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { NamedNode } from 'rdflib'
import styles from './Ordering.styles.css'
import { questionaireContext, type QuestionaireContext } from '../../../context'
import { readQuestionValue, readQuestionValues } from '../../../service/questionAccessors'
import { shuffleDifferent } from '../../../service/shuffle'
import { renderFormattedText } from '../../shared/formatting'
import '../../shared/OrderingAnswer'

@customElement('questionaire-pane-take-question-ordering')
export default class QuestionairePaneTakeQuestionOrdering extends WebComponent {
  static styles = styles

  @consume({ context: questionaireContext, subscribe: true })
  accessor questionaire: QuestionaireContext = undefined as unknown as QuestionaireContext

  @property({ attribute: false })
  accessor question: NamedNode | null = null

  @property({ attribute: false })
  accessor answer: string[] | null = null

  @state()
  private accessor draftAnswer: string[] = []

  private loadedQuestionUri: string | null = null
  private initialAnswerToEmit: string[] | null = null

  protected willUpdate () {
    const store = this.questionaire?.store
    const question = this.question
    if (!store || !question || this.loadedQuestionUri === question.uri) return
    const items = readQuestionValues(store, question, 'item')
    this.draftAnswer = this.answer?.length ? this.answer.slice() : shuffleDifferent(items.length ? items : ['Step 1', 'Step 2', 'Step 3'])
    this.initialAnswerToEmit = this.answer?.length ? null : this.draftAnswer.slice()
    this.loadedQuestionUri = question.uri
  }

  protected updated (_changedProperties: PropertyValues) {
    if (!this.initialAnswerToEmit) return
    const answer = this.initialAnswerToEmit
    this.initialAnswerToEmit = null
    this.dispatchAnswer(answer)
  }

  private dispatchAnswer (answer: string[]) {
    if (!this.question) return
    this.dispatchEvent(new CustomEvent('questionaire-answer-changed', {
      bubbles: true, composed: true, detail: { questionUri: this.question.uri, answer }
    }))
  }

  render () {
    const title = this.questionaire?.store && this.question
      ? readQuestionValue(this.questionaire.store, this.question, 'title')
      : ''
    return html`
      <section class="questionaire-pane-take-question-ordering">
        <div class="questionaire-pane-take-question-ordering-type">Ordering</div>
        <h2 class="questionaire-pane-take-question-ordering-title">${renderFormattedText(title || 'Untitled question')}</h2>
        <questionaire-ordering-answer .answer=${this.draftAnswer}
          @questionaire-card-answer-changed=${(event: CustomEvent<{ answer: string[] }>) => {
            event.stopPropagation()
            this.draftAnswer = event.detail.answer
            this.dispatchAnswer(event.detail.answer)
          }}></questionaire-ordering-answer>
      </section>
    `
  }
}
