import { html } from 'lit'
import { state } from 'lit/decorators.js'
import { customElement } from 'solid-ui'
import { sym, type NamedNode } from 'rdflib'
import styles from './Classification.styles.css'
import QuestionairePaneCreateQuestionCardBase from '../card-base/CardBase'
import { readQuestionValue, readQuestionValues } from '../../../../service/questionAccessors'
import '../header/Header'
import '../footer/Footer'
import 'solid-ui/components/combobox'
import '~icons/lucide/plus'
import '~icons/lucide/trash-2'

@customElement('questionaire-pane-create-question-classification')
export default class Classification extends QuestionairePaneCreateQuestionCardBase {
  static styles = styles
  @state() private accessor draftTitle = ''
  @state() private accessor options: string[] = []
  @state() private accessor statements: Array<{ statement: string, classification: string }> = []
  @state() private accessor loaded = ''

  protected willUpdate () {
    const question = this.question
    const store = this.getStore()
    if (!question || !store || this.loaded === question.uri) return
    this.draftTitle = readQuestionValue(store, question, 'title')
    this.options = readQuestionValues(store, question, 'classificationOption')
    const resources = store.each(question, this.getClassificationPredicate(), undefined, question.doc())
      .filter((item): item is NamedNode => item.termType === 'NamedNode')
      .sort((left, right) => Number(store.any(left, this.positionPredicate(), undefined, question.doc())?.value ?? 0) - Number(store.any(right, this.positionPredicate(), undefined, question.doc())?.value ?? 0))
    this.statements = resources.map(resource => ({
      statement: store.any(resource, this.statementPredicate(), undefined, question.doc())?.value ?? '',
      classification: store.any(resource, this.correctPredicate(), undefined, question.doc())?.value ?? ''
    }))
    if (!this.options.length) this.options = ['', '']
    if (!this.statements.length) this.statements = [{ statement: '', classification: '' }]
    this.loaded = question.uri
  }

  private getClassificationPredicate () { return sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#classificationStatement') }
  private statementPredicate () { return sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#statementText') }
  private correctPredicate () { return sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#correctClassification') }
  private positionPredicate () { return sym('https://schema.org/position') }

  private async save () {
    const question = this.question
    const logic = this.getQuestionLogic()
    if (!question || !logic) return
    await logic.updateQuestionText({ question, title: this.draftTitle.trim() })
    await logic.updateQuestionClassification({
      question,
      options: this.options.filter(value => value.trim()),
      statements: this.statements.filter(item => item.statement.trim() && item.classification.trim())
    })
    this.emitQuestionChanged()
    this.emitQuestionSaved()
  }

  render () {
    return html`
      <section class="questionaire-create-classification">
        <questionaire-pane-create-question-header .questionNumber=${this.getQuestionNumber()} .questionTypeLabel=${'Classification'} @questionaire-question-header-delete=${() => { void this.deleteQuestion() }}></questionaire-pane-create-question-header>
        <label>Question <input .value=${this.draftTitle} @input=${(event: Event) => { this.draftTitle = (event.target as HTMLInputElement).value }} placeholder="What should learners classify?"></label>
        <div class="classification-options">
          <div class="classification-heading"><label>Classification options</label><button type="button" @click=${() => { this.options = [...this.options, ''] }}><icon-lucide-plus></icon-lucide-plus>Add option</button></div>
          ${this.options.map((option, index) => html`<div class="classification-row"><input .value=${option} @input=${(event: Event) => { const next = [...this.options]; next[index] = (event.target as HTMLInputElement).value; this.options = next }}><button type="button" aria-label="Remove option" @click=${() => { this.options = this.options.filter((_, itemIndex) => itemIndex !== index) }}><icon-lucide-trash-2></icon-lucide-trash-2></button></div>`)}
        </div>
        <div class="classification-statements">
          <div class="classification-heading"><label>Statements</label><button type="button" @click=${() => { this.statements = [...this.statements, { statement: '', classification: '' }] }}><icon-lucide-plus></icon-lucide-plus>Add statement</button></div>
          ${this.statements.map((item, index) => html`<div class="classification-row classification-statement-row"><input placeholder="Statement" .value=${item.statement} @input=${(event: Event) => { const next = [...this.statements]; next[index] = { ...next[index], statement: (event.target as HTMLInputElement).value }; this.statements = next }}><solid-ui-combobox aria-label="Correct classification" .value=${item.classification} @change=${(event: Event) => { const next = [...this.statements]; next[index] = { ...next[index], classification: (event.currentTarget as HTMLElement & { value?: string }).value ?? '' }; this.statements = next }}><solid-ui-combobox-option value="">Correct classification</solid-ui-combobox-option>${this.options.filter(value => value.trim()).map(option => html`<solid-ui-combobox-option value=${option}>${option}</solid-ui-combobox-option>`)}</solid-ui-combobox><button type="button" aria-label="Remove statement" @click=${() => { this.statements = this.statements.filter((_, itemIndex) => itemIndex !== index) }}><icon-lucide-trash-2></icon-lucide-trash-2></button></div>`)}
        </div>
        <questionaire-pane-create-question-footer .statusLabel=${this.draftDirty ? 'Changes not saved' : 'Saved'} .saveDisabled=${!this.draftDirty} .cancelDisabled=${!this.draftDirty} @questionaire-question-footer-save=${() => { void this.save() }}></questionaire-pane-create-question-footer>
      </section>
    `
  }
}
