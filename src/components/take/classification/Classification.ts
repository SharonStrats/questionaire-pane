import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import { consume } from '@lit/context'
import { type NamedNode } from 'rdflib'
import { questionaireContext, type QuestionaireContext } from '../../../context'
import { questionairePredicates } from '../../../service/predicates'
import styles from './Classification.styles.css'

import 'solid-ui/components/combobox'

@customElement('questionaire-pane-take-question-classification')
export default class Classification extends WebComponent {
  static styles = styles
  @consume({ context: questionaireContext, subscribe: true }) accessor questionaire: QuestionaireContext = undefined as unknown as QuestionaireContext
  @property({ attribute: false }) accessor question: NamedNode | null = null
  @property({ attribute: false }) accessor answer: string[] | null = null

  render () {
    const store = this.questionaire?.store
    const question = this.question
    if (!store || !question) return html``
    const options = store.each(question, questionairePredicates.question.classificationOption, undefined, question.doc()).map(value => value.value)
    const statements = store.each(question, questionairePredicates.question.classificationStatement, undefined, question.doc())
      .filter((value): value is NamedNode => value.termType === 'NamedNode')
      .sort((left, right) => Number(store.any(left, questionairePredicates.question.position, undefined, question.doc())?.value ?? 0) - Number(store.any(right, questionairePredicates.question.position, undefined, question.doc())?.value ?? 0))
    const answers = this.answer ?? []
    return html`
      <div class="classification-take-list">
        ${statements.map((resource, index) => {
          const statement = store.any(resource, questionairePredicates.question.statementText, undefined, question.doc())?.value ?? ''
          return html`<label class="classification-take-row"><span>${statement}</span><solid-ui-combobox aria-label=${`Classification for ${statement}`} .value=${answers[index] ?? ''} @change=${(event: Event) => {
            const next = [...answers]
            next[index] = (event.currentTarget as HTMLElement & { value?: string }).value ?? ''
            this.dispatchEvent(new CustomEvent('questionaire-card-answer-changed', { bubbles: true, composed: true, detail: { answer: next } }))
          }}><solid-ui-combobox-option value="">Select classification</solid-ui-combobox-option>${options.map(option => html`<solid-ui-combobox-option value=${option}>${option}</solid-ui-combobox-option>`)}</solid-ui-combobox></label>`
        })}
      </div>
    `
  }
}
