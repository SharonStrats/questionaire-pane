import { html } from 'lit'
import { keyed } from 'lit/directives/keyed.js'
import { consume } from '@lit/context'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { NamedNode } from 'rdflib'
import styles from './Match.styles.css'
import { questionaireContext, type QuestionaireContext } from '../../../context'
import { readQuestionValue, readQuestionValues } from '../../../service/questionAccessors'
import { shuffleDifferent } from '../../../service/shuffle'
import { renderFormattedText } from '../../shared/formatting'
import '../../shared/MatchingAnswer'

@customElement('questionaire-pane-take-question-match')
export default class QuestionairePaneTakeQuestionMatch extends WebComponent {
  static styles = styles

  @consume({ context: questionaireContext, subscribe: true })
  accessor questionaire: QuestionaireContext = undefined as unknown as QuestionaireContext

  @property({ attribute: false })
  accessor question: NamedNode | null = null

  @property({ attribute: false })
  accessor answer: string[] | null = null

  @state()
  private accessor draftAnswer: string[] = []

  @state()
  private accessor leftItems: string[] = []

  @state()
  private accessor rightItems: string[] = []

  private loadedQuestionUri: string | null = null

  protected willUpdate () {
    const store = this.questionaire?.store
    const question = this.question
    if (!store || !question || this.loadedQuestionUri === question.uri) return
    const left = readQuestionValues(store, question, 'leftItem')
    const right = readQuestionValues(store, question, 'rightItem')
    this.leftItems = left.length ? left : ['Roots', 'Leaves']
    this.rightItems = shuffleDifferent(right.length ? right : ['Absorb water', 'Make food'])
    this.draftAnswer = this.answer?.slice() ?? this.leftItems.map(item => `${item}|||`)
    this.loadedQuestionUri = question.uri
  }

  render () {
    const title = this.questionaire?.store && this.question
      ? readQuestionValue(this.questionaire.store, this.question, 'title')
      : ''
    return html`
      <section class="questionaire-pane-take-question-match">
        <div class="questionaire-pane-take-question-match-type">Match</div>
        <h2 class="questionaire-pane-take-question-match-title">${renderFormattedText(title || 'Untitled question')}</h2>
        ${keyed(this.question?.uri, html`<questionaire-matching-answer .leftItems=${this.leftItems} .rightItems=${this.rightItems} .answer=${this.draftAnswer}
          @questionaire-card-answer-changed=${(event: CustomEvent<{ answer: string[] }>) => {
            event.stopPropagation()
            this.draftAnswer = event.detail.answer
            if (!this.question) return
            this.dispatchEvent(new CustomEvent('questionaire-answer-changed', {
              bubbles: true, composed: true, detail: { questionUri: this.question.uri, answer: this.draftAnswer }
            }))
          }}></questionaire-matching-answer>`)}
      </section>
    `
  }
}
