import { html } from 'lit'
import { state } from 'lit/decorators.js'
import { customElement } from 'solid-ui'
import styles from './ShortAnswer.styles.css'
import QuestionairePaneCreateQuestionCardBase from '../card-base/CardBase'
import { readQuestionAllowsAnyAnswer, readQuestionGradingCriteria, readQuestionValue, readQuestionValues } from '../../../../service/questionAccessors'
import type { GradingCriterion } from '../../../../service/shortAnswerSidecarClient'
import { getQuestionnaireFormat } from '../../../../service/questionQueries'
import '../header/Header'
import '../footer/Footer'
import '../image-upload/ImageUpload'
import '../../../shared/FormattingToolbar'
import '../../../shared/FormattedTextEditor'
import '~icons/lucide/chevron-down'
import '~icons/lucide/info'
import '~icons/lucide/pencil'

@customElement('questionaire-pane-create-question-short-answer')
export default class QuestionairePaneCreateQuestionShortAnswer extends QuestionairePaneCreateQuestionCardBase {
  static styles = styles

  @state()
  private accessor draftTitle = ''

  @state()
  private accessor draftHint = ''

  @state()
  private accessor draftExplanation = ''

  @state()
  private accessor draftImage = ''

  @state()
  private accessor draftPoints = '1'

  @state()
  private accessor draftAnswers: string[] = []

  @state()
  private accessor draftCriteria: GradingCriterion[] = []

  @state()
  private accessor draftAnyAnswer = false

  @state()
  private accessor saveError = ''

  @state()
  private accessor loadedQuestionUri: string | null = null

  protected willUpdate () {
    const question = this.question
    if (!question || this.loadedQuestionUri === question.uri) {
      return
    }

    this.draftTitle = this.getQuestionTitle()
    this.draftHint = this.getQuestionHint()
    this.draftExplanation = readQuestionValue(this.getStore()!, question, 'explanation')
    this.draftImage = readQuestionValue(this.getStore()!, question, 'image')
    this.draftPoints = String(this.getQuestionPoints())
    this.draftAnswers = readQuestionValues(this.getStore()!, question, 'answer')
    this.draftCriteria = readQuestionGradingCriteria(this.getStore()!, question)
    this.draftAnyAnswer = readQuestionAllowsAnyAnswer(this.getStore()!, question)
    this.loadedQuestionUri = question.uri
  }

  protected resetDraft () {
    super.resetDraft()
    this.loadedQuestionUri = null
    this.saveError = ''
  }

  private getQuestionTitle () {
    const store = this.getStore()
    const question = this.question
    if (!store || !question) {
      return ''
    }

    return readQuestionValue(store, question, 'title')
  }

  private getQuestionHint () {
    const store = this.getStore()
    const question = this.question
    if (!store || !question) {
      return ''
    }

    return readQuestionValue(store, question, 'hint')
  }

  private getQuestionPoints () {
    const store = this.getStore()
    const question = this.question
    if (!store || !question) {
      return 1
    }

    const raw = readQuestionValue(store, question, 'points') || '1'
    const parsed = Number.parseInt(raw, 10)
    return Number.isFinite(parsed) ? parsed : 1
  }

  private async persistQuestionCard () {
    const question = this.question
    const logic = this.getQuestionLogic()
    if (!question || !logic) {
      return
    }

    const title = this.draftTitle.trim()
    const hint = this.draftHint.trim()
    const explanation = this.draftExplanation.trim()
    const image = this.draftImage.trim()
    const points = Number.parseInt(this.draftPoints, 10)
    const criteria = this.draftCriteria.filter(({ criterion }) => criterion.trim())

    if (criteria.some(({ points }) => !Number.isInteger(points) || points < 1)) {
      this.saveError = 'Each grading criterion needs a positive whole-number weight.'
      return
    }

    try {
      await logic.updateQuestionText({ question, title })
      await logic.updateQuestionHint({ question, hint })
      await logic.updateQuestionExplanation({ question, explanation })
      await logic.updateQuestionImage({ question, image })
      await logic.updateQuestionPoints({ question, points: Number.isFinite(points) ? points : 0 })
      await logic.updateQuestionAnswers({ question, answers: this.draftAnswers, anyAnswer: this.draftAnyAnswer })
      await logic.updateQuestionGradingCriteria({ question, criteria })
      this.saveError = ''
      this.emitQuestionChanged()
      this.emitQuestionSaved()
    } catch (error) {
      this.saveError = error instanceof Error ? error.message : 'Unable to save the question.'
    }
  }

  private addAnswerAfter (index: number) {
    this.draftAnswers = [
      ...this.draftAnswers.slice(0, index + 1),
      '',
      ...this.draftAnswers.slice(index + 1)
    ]
    void this.updateComplete.then(() => {
      const input = this.renderRoot.querySelectorAll<HTMLInputElement>('input[placeholder="Enter an accepted answer..."]')[index + 1]
      input?.focus()
    })
  }

  private addCriterionAfter (index: number) {
    this.draftCriteria = [
      ...this.draftCriteria.slice(0, index + 1),
      { criterion: '', points: 1 },
      ...this.draftCriteria.slice(index + 1)
    ]
    void this.updateComplete.then(() => {
      const input = this.renderRoot.querySelectorAll<HTMLInputElement>('input[placeholder="What should a correct answer include?"]')[index + 1]
      input?.focus()
    })
  }

  render() {
    const store = this.getStore()
    const question = this.question

    if (!store || !question) {
      return html``
    }

    const title = this.draftTitle
    const hint = this.draftHint || this.getQuestionHint()
    const explanation = this.draftExplanation
    const points = this.draftPoints || String(this.getQuestionPoints())
    const answerRows = this.draftAnswers.length > 0 ? this.draftAnswers : ['']
    const questionNumber = this.getQuestionNumber()
    const usesQuizAuthoring = this.questionaire?.subject
      ? getQuestionnaireFormat(store, this.questionaire.subject) !== 'survey'
      : true

    return html`
      <section class="questionaire-pane-create-question-short-answer">
        <questionaire-pane-create-question-header
          .questionNumber=${questionNumber}
          .questionTypeLabel=${'Short Answer'}
          @questionaire-question-header-delete=${() => { void this.deleteQuestion() }}
        ></questionaire-pane-create-question-header>

        <div class="questionaire-pane-create-question-short-answer-field">
          <label>Question type</label>
          <div class="questionaire-pane-create-question-short-answer-type-card">
            <div class="questionaire-pane-create-question-short-answer-type-icon">
              <icon-lucide-pencil></icon-lucide-pencil>
            </div>
            <div class="questionaire-pane-create-question-short-answer-type-copy">
              <div class="questionaire-pane-create-question-short-answer-type-title">Short Answer</div>
              <div class="questionaire-pane-create-question-short-answer-type-description">Free-text response</div>
            </div>
            <div class="questionaire-pane-create-question-short-answer-type-chevron">
              <icon-lucide-chevron-down></icon-lucide-chevron-down>
            </div>
          </div>
        </div>

        <div class="questionaire-pane-create-question-short-answer-field">
          <label>More details <span>(optional)</span></label>
          <textarea
            class="questionaire-pane-create-question-short-answer-input"
            rows="4"
            placeholder="Shown after an incorrect answer to explain the concept..."
            .value=${explanation}
            @input=${(event: Event) => {
              this.draftExplanation = (event.currentTarget as HTMLTextAreaElement).value
            }}
          ></textarea>
        </div>

        <questionaire-pane-create-question-image-upload
          .question=${question}
          .image=${this.draftImage}
          @questionaire-question-image-changed=${(event: CustomEvent<{ image: string }>) => {
            this.draftImage = event.detail.image
            this.emitQuestionChanged()
          }}
        ></questionaire-pane-create-question-image-upload>

        <div class="questionaire-pane-create-question-short-answer-field">
          <label>Question</label>
          <questionaire-pane-formatted-text-editor
            class="questionaire-pane-create-question-short-answer-textarea"
            placeholder="Type your question here..."
            .value=${title}
            @questionaire-formatted-text-input=${(event: CustomEvent<{ value: string }>) => {
              this.draftTitle = event.detail.value
            }}
          ></questionaire-pane-formatted-text-editor>
          <questionaire-pane-formatting-toolbar></questionaire-pane-formatting-toolbar>
        </div>

        <div class="questionaire-pane-create-question-short-answer-field">
          <label>Hint <span>(optional)</span></label>
          <input
            class="questionaire-pane-create-question-short-answer-input"
            type="text"
            placeholder="Shown to respondents as a hint..."
            .value=${hint}
            @input=${(event: Event) => {
              this.draftHint = (event.currentTarget as HTMLInputElement).value
            }}
          />
        </div>

        ${usesQuizAuthoring ? html`
          <div class="questionaire-pane-create-question-short-answer-field">
            <label>
              <input
                type="checkbox"
                aria-label="Any answer is fine"
                .checked=${this.draftAnyAnswer}
                @change=${(event: Event) => { this.draftAnyAnswer = (event.currentTarget as HTMLInputElement).checked }}
              />
              Any answer is fine
            </label>
          </div>
          <div class="questionaire-pane-create-question-short-answer-field">
            <div class="questionaire-pane-create-question-short-answer-field-header">
              <label>Accepted answers</label>
              <button
                class="questionaire-pane-create-question-short-answer-add-answer"
                type="button"
                @click=${() => { this.draftAnswers = [...this.draftAnswers, ''] }}
              >Add answer</button>
            </div>
            ${answerRows.map((answer, index) => html`
                <div class="questionaire-pane-create-question-short-answer-answer">
                  <input
                    class="questionaire-pane-create-question-short-answer-input"
                    type="text"
                    required=${index === 0}
                    placeholder="Enter an accepted answer..."
                    .value=${answer}
                    @input=${(event: Event) => {
                      const answers = this.draftAnswers.slice()
                      answers[index] = (event.currentTarget as HTMLInputElement).value
                      this.draftAnswers = answers
                    }}
                    @keydown=${(event: KeyboardEvent) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        this.addAnswerAfter(index)
                      }
                    }}
                  />
                  ${index > 0 ? html`
                    <button
                      class="questionaire-pane-create-question-short-answer-remove-answer"
                      type="button"
                      aria-label="Remove accepted answer"
                      @click=${() => {
                        this.draftAnswers = this.draftAnswers.filter((_, answerIndex) => answerIndex !== index)
                      }}
                    >Remove</button>
                  ` : ''}
                </div>
              `)}
          </div>
          <div class="questionaire-pane-create-question-short-answer-field">
            <div class="questionaire-pane-create-question-short-answer-field-header">
              <label>Grading criteria <span>(optional)</span></label>
              <button
                class="questionaire-pane-create-question-short-answer-add-criterion"
                type="button"
                @click=${() => { this.draftCriteria = [...this.draftCriteria, { criterion: '', points: 1 }] }}
              >Add criterion</button>
            </div>
            ${this.draftCriteria.length > 0
              ? this.draftCriteria.map((criterion, index) => html`
                <div class="questionaire-pane-create-question-short-answer-criterion">
                  <input
                    class="questionaire-pane-create-question-short-answer-input"
                    type="text"
                    placeholder="What should a correct answer include?"
                    .value=${criterion.criterion}
                    @input=${(event: Event) => {
                      const criteria = this.draftCriteria.slice()
                      criteria[index] = { ...criteria[index], criterion: (event.currentTarget as HTMLInputElement).value }
                      this.draftCriteria = criteria
                      this.saveError = ''
                    }}
                    @keydown=${(event: KeyboardEvent) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        this.addCriterionAfter(index)
                      }
                    }}
                  />
                  <input
                    class="questionaire-pane-create-question-short-answer-input questionaire-pane-create-question-short-answer-criterion-points"
                    type="number"
                    min="1"
                    step="1"
                    required
                    aria-label=${`Criterion ${index + 1} weight in points`}
                    .value=${String(criterion.points)}
                    @change=${(event: Event) => {
                      const points = Number((event.currentTarget as HTMLInputElement).value)
                      if (!Number.isInteger(points) || points < 1) {
                        this.saveError = 'Each grading criterion needs a positive whole-number weight.'
                        return
                      }
                      const criteria = this.draftCriteria.slice()
                      criteria[index] = { ...criteria[index], points }
                      this.draftCriteria = criteria
                      this.saveError = ''
                    }}
                  />
                  <button
                    class="questionaire-pane-create-question-short-answer-remove-criterion"
                    type="button"
                    aria-label="Remove criterion"
                    @click=${() => {
                      this.draftCriteria = this.draftCriteria.filter((_, criterionIndex) => criterionIndex !== index)
                      this.saveError = ''
                    }}
                  >Remove</button>
                </div>
              `)
              : html`<div class="questionaire-pane-create-question-short-answer-criteria-note">Accepted answers remain the fallback when no criteria are added. Give each criterion a point weight to control its share of the total score.</div>`}
          </div>
        ` : ''}

        ${this.saveError ? html`<p class="questionaire-pane-create-question-short-answer-save-error" role="alert">${this.saveError}</p>` : ''}

        <questionaire-pane-create-question-footer
          .points=${String(points)}
          .statusLabel=${this.draftDirty ? 'Changes not saved' : 'Saved'}
          .saveDisabled=${!this.draftDirty}
          .cancelDisabled=${!this.draftDirty}
          .saveLabel=${'Save question'}
          @questionaire-question-footer-points-changed=${(event: CustomEvent<{ points: string }>) => {
            this.draftPoints = event.detail.points
          }}
          @questionaire-question-footer-save=${() => {
            void this.persistQuestionCard()
          }}
        ></questionaire-pane-create-question-footer>
      </section>
    `
  }
}
