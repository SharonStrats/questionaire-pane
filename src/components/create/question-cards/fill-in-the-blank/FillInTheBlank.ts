import { html } from 'lit'
import { state } from 'lit/decorators.js'
import { customElement } from 'solid-ui'
import styles from './FillInTheBlank.styles.css'
import QuestionairePaneCreateQuestionCardBase from '../card-base/CardBase'
import '../../../shared/FormattingToolbar'
import '../../../shared/FormattedTextEditor'
import { readQuestionResponseKinds, readQuestionResponsePartDetails, readQuestionValue, readQuestionValues } from '../../../../service/questionAccessors'
import type { GradingCriterion } from '../../../../service/shortAnswerSidecarClient'
import '../header/Header'
import '../footer/Footer'
import '../image-upload/ImageUpload'
import '~icons/lucide/chevron-down'
import '~icons/lucide/info'
import 'solid-ui/components/combobox'
import 'solid-ui/components/combobox-option'

@customElement('questionaire-pane-create-question-fill-in-the-blank')
export default class QuestionairePaneCreateQuestionFillInTheBlank extends QuestionairePaneCreateQuestionCardBase {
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
  private accessor pointsCustomized = false

  @state()
  private accessor draftAnswers: string[] = []

  @state()
  private accessor draftResponseKinds: Array<'short-text' | 'long-text'> = []

  @state()
  private accessor draftPartAnswers: string[][] = []

  @state()
  private accessor draftPartCriteria: GradingCriterion[][] = []

  @state()
  private accessor draftPartAnyAnswers: boolean[] = []

  @state()
  private accessor saveError = ''

  @state()
  private accessor loadedQuestionUri: string | null = null

  protected willUpdate () {
    const question = this.question
    if (!question || this.loadedQuestionUri === question.uri) {
      return
    }

    const title = this.getQuestionTitle()
    const storedPoints = this.getQuestionPoints()
    this.draftTitle = title
    this.draftHint = this.getQuestionHint()
    this.draftExplanation = readQuestionValue(this.getStore()!, question, 'explanation')
    this.draftImage = readQuestionValue(this.getStore()!, question, 'image')
    this.draftPoints = String(storedPoints)
    this.pointsCustomized = storedPoints !== this.getBlankCount(title)
    this.draftAnswers = this.getQuestionAnswers()
    const responseKinds = readQuestionResponseKinds(this.getStore()!, question)
    this.draftResponseKinds = responseKinds.length > 0
      ? responseKinds
      : Array.from({ length: this.getBlankCount(title) }, () => 'short-text' as const)
    const partDetails = readQuestionResponsePartDetails(this.getStore()!, question)
    this.draftPartAnswers = this.draftResponseKinds.map((kind, index) => {
      const saved = partDetails[index]?.answers ?? []
      if (saved.length > 0) return saved
      return [this.draftAnswers[index] ?? '']
    })
    this.draftPartCriteria = this.draftResponseKinds.map((_, index) => partDetails[index]?.criteria ?? [])
    this.draftPartAnyAnswers = this.draftResponseKinds.map((_, index) => partDetails[index]?.anyAnswer === true)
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

  private getQuestionAnswers () {
    const store = this.getStore()
    const question = this.question
    if (!store || !question) {
      return ['']
    }

    const answers = readQuestionValues(store, question, 'answer')
    return answers.length > 0 ? answers : ['']
  }

  private getBlankCount (title: string) {
    return Math.max(1, title.match(/\[_{2,}\]/g)?.length ?? 0)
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
    const blankCount = this.getBlankCount(this.draftTitle)
    const kinds = Array.from({ length: blankCount }, (_, index) => this.draftResponseKinds[index] ?? 'short-text')
    const answers = Array.from({ length: blankCount }, (_, index) => kinds[index] === 'long-text'
      ? (this.draftPartAnswers[index] ?? []).map(answer => answer.trim()).find(Boolean) ?? ''
      : (this.draftPartAnswers[index] ?? []).map(answer => answer.trim()).find(Boolean) ?? (this.draftAnswers[index] ?? '').trim())
    const responsePartDetails = kinds.map((kind, index) => ({
      answers: this.draftPartAnswers[index] ?? [],
      criteria: kind === 'long-text'
        ? (this.draftPartCriteria[index] ?? []).filter(({ criterion }) => criterion.trim())
        : [],
      anyAnswer: this.draftPartAnyAnswers[index] === true
    }))

    if (responsePartDetails.some(details => details?.criteria.some(({ points }) => !Number.isInteger(points) || points < 1))) {
      this.saveError = 'Each grading criterion needs a positive whole-number weight.'
      return
    }

    try {
      await logic.updateQuestionText({ question, title })
      await logic.updateQuestionHint({ question, hint })
      await logic.updateQuestionExplanation({ question, explanation })
      await logic.updateQuestionImage({ question, image })
      await logic.updateQuestionPoints({ question, points: Number.isFinite(points) ? points : 0 })
      await logic.updateQuestionAnswers({
        question,
        answers,
        responseKinds: kinds,
        responsePartDetails
      })
      this.saveError = ''
      this.emitQuestionChanged()
      this.emitQuestionSaved()
    } catch (error) {
      this.saveError = error instanceof Error ? error.message : 'Unable to save the question.'
    }
  }

  private insertBlank () {
    const editor = this.renderRoot.querySelector<HTMLElement & {
      insertTextAtSelection: (text: string) => void
    }>('questionaire-pane-formatted-text-editor')
    editor?.insertTextAtSelection('[____]')
  }

  private updateAnswer (index: number, value: string) {
    this.draftDirty = true
    const answers = this.draftAnswers.slice()
    while (answers.length <= index) {
      answers.push('')
    }

    answers[index] = value
    this.draftAnswers = answers
  }

  private updateResponseKind (index: number, kind: 'short-text' | 'long-text') {
    this.draftDirty = true
    const kinds = this.draftResponseKinds.slice()
    while (kinds.length <= index) kinds.push('short-text')
    kinds[index] = kind
    this.draftResponseKinds = kinds

    if (kind === 'long-text' && !(this.draftPartAnswers[index]?.length)) {
      this.updatePartAnswers(index, [this.draftAnswers[index] ?? ''])
    }
    if (kind === 'short-text' && !this.draftAnswers[index]?.trim()) {
      const firstAccepted = this.draftPartAnswers[index]?.find(answer => answer.trim())
      if (firstAccepted) this.updateAnswer(index, firstAccepted)
    }
  }

  private updatePartAnswers (index: number, answers: string[]) {
    this.draftDirty = true
    const all = this.draftPartAnswers.slice()
    while (all.length <= index) all.push([])
    all[index] = answers
    this.draftPartAnswers = all
  }

  private updatePartCriteria (index: number, criteria: GradingCriterion[]) {
    this.draftDirty = true
    const all = this.draftPartCriteria.slice()
    while (all.length <= index) all.push([])
    all[index] = criteria
    this.draftPartCriteria = all
    this.saveError = ''
  }

  private focusInput (blank: number, selector: string, position: number) {
    void this.updateComplete.then(() => {
      const scope = this.renderRoot.querySelectorAll('.questionaire-pane-create-question-fill-in-the-blank-answer-row')[blank]
      scope?.querySelectorAll<HTMLInputElement>(selector)[position]?.focus()
    })
  }

  private partAnswers (blank: number) {
    return this.draftPartAnswers[blank]?.length ? this.draftPartAnswers[blank] : ['']
  }

  private addPartAnswerAfter (blank: number, index: number) {
    const answers = this.partAnswers(blank)
    this.updatePartAnswers(blank, [...answers.slice(0, index + 1), '', ...answers.slice(index + 1)])
    this.focusInput(blank, '.questionaire-pane-create-question-fill-in-the-blank-accepted-answer input', index + 1)
  }

  private addPartCriterionAfter (blank: number, index: number) {
    const criteria = this.draftPartCriteria[blank] ?? []
    this.updatePartCriteria(blank, [...criteria.slice(0, index + 1), { criterion: '', points: 1 }, ...criteria.slice(index + 1)])
    this.focusInput(blank, '.questionaire-pane-create-question-fill-in-the-blank-criterion input[type="text"]', index + 1)
  }

  private renderExplanationFields (blank: number, includeCriteria = true) {
    const answers = this.partAnswers(blank)
    const criteria = this.draftPartCriteria[blank] ?? []
    return html`
      <div class="questionaire-pane-create-question-fill-in-the-blank-explanation">
        <div class="questionaire-pane-create-question-fill-in-the-blank-field-header">
          <label>Accepted answers</label>
          <button
            class="questionaire-pane-create-question-fill-in-the-blank-link-button"
            type="button"
            @click=${() => this.addPartAnswerAfter(blank, answers.length - 1)}
          >Add answer</button>
        </div>
        <label>
          <input
            type="checkbox"
            aria-label=${`Blank ${blank + 1} any answer is fine`}
            .checked=${this.draftPartAnyAnswers[blank] === true}
            @change=${(event: Event) => {
              this.draftDirty = true
              const next = this.draftPartAnyAnswers.slice()
              next[blank] = (event.currentTarget as HTMLInputElement).checked
              this.draftPartAnyAnswers = next
            }}
          />
          Any answer is fine
        </label>
        ${answers.map((answer, index) => html`
          <div class="questionaire-pane-create-question-fill-in-the-blank-accepted-answer">
            <input
              class="questionaire-pane-create-question-fill-in-the-blank-input"
              type="text"
              aria-label=${`Blank ${blank + 1} accepted answer ${index + 1}`}
              placeholder="Enter an accepted answer..."
              .value=${answer}
              @input=${(event: Event) => {
                const next = answers.slice()
                next[index] = (event.currentTarget as HTMLInputElement).value
                this.updatePartAnswers(blank, next)
              }}
              @keydown=${(event: KeyboardEvent) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  this.addPartAnswerAfter(blank, index)
                }
              }}
            />
            ${index > 0 ? html`
              <button
                class="questionaire-pane-create-question-fill-in-the-blank-link-button questionaire-pane-create-question-fill-in-the-blank-remove"
                type="button"
                aria-label="Remove accepted answer"
                @click=${() => this.updatePartAnswers(blank, answers.filter((_, answerIndex) => answerIndex !== index))}
              >Remove</button>
            ` : ''}
          </div>
        `)}

        ${includeCriteria ? html`<div class="questionaire-pane-create-question-fill-in-the-blank-field-header">
          <label>Grading criteria <span>(optional)</span></label>
          <button
            class="questionaire-pane-create-question-fill-in-the-blank-link-button"
            type="button"
            @click=${() => this.addPartCriterionAfter(blank, criteria.length - 1)}
          >Add criterion</button>
        </div>
        ${criteria.length > 0
          ? criteria.map((criterion, index) => html`
            <div class="questionaire-pane-create-question-fill-in-the-blank-criterion">
              <input
                class="questionaire-pane-create-question-fill-in-the-blank-input"
                type="text"
                aria-label=${`Blank ${blank + 1} criterion ${index + 1}`}
                placeholder="What should a correct answer include?"
                .value=${criterion.criterion}
                @input=${(event: Event) => {
                  const next = criteria.slice()
                  next[index] = { ...next[index], criterion: (event.currentTarget as HTMLInputElement).value }
                  this.updatePartCriteria(blank, next)
                }}
                @keydown=${(event: KeyboardEvent) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    this.addPartCriterionAfter(blank, index)
                  }
                }}
              />
              <input
                class="questionaire-pane-create-question-fill-in-the-blank-input questionaire-pane-create-question-fill-in-the-blank-criterion-points"
                type="number"
                min="1"
                step="1"
                required
                aria-label=${`Blank ${blank + 1} criterion ${index + 1} weight in points`}
                .value=${String(criterion.points)}
                @change=${(event: Event) => {
                  const points = Number((event.currentTarget as HTMLInputElement).value)
                  if (!Number.isInteger(points) || points < 1) {
                    this.saveError = 'Each grading criterion needs a positive whole-number weight.'
                    return
                  }
                  const next = criteria.slice()
                  next[index] = { ...next[index], points }
                  this.updatePartCriteria(blank, next)
                }}
              />
              <button
                class="questionaire-pane-create-question-fill-in-the-blank-link-button questionaire-pane-create-question-fill-in-the-blank-remove"
                type="button"
                aria-label="Remove criterion"
                @click=${() => this.updatePartCriteria(blank, criteria.filter((_, criterionIndex) => criterionIndex !== index))}
              >Remove</button>
            </div>
          `)
          : html`<div class="questionaire-pane-create-question-fill-in-the-blank-criteria-note">Accepted answers remain the fallback when no criteria are added. Give each criterion a point weight to control its share of this blank's score.</div>`}
        ` : ''}
      </div>
    `
  }

  private updateQuestionDraftTitle (value: string) {
    this.draftDirty = true
    this.draftTitle = value
    if (!this.pointsCustomized) {
      this.draftPoints = String(this.getBlankCount(value))
    }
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
    const blankCount = this.getBlankCount(title)
    const answers = this.draftAnswers.concat(
      Array.from({ length: Math.max(0, blankCount - this.draftAnswers.length) }, () => '')
    )
    const responseKinds = this.draftResponseKinds.concat(
      Array.from({ length: Math.max(0, blankCount - this.draftResponseKinds.length) }, () => 'short-text' as const)
    )
    const questionNumber = this.getQuestionNumber()

    return html`
      <section class="questionaire-pane-create-question-fill-in-the-blank">
        <questionaire-pane-create-question-header
          .questionNumber=${questionNumber}
          .questionTypeLabel=${'Fill in the Blank'}
          @questionaire-question-header-delete=${() => { void this.deleteQuestion() }}
        ></questionaire-pane-create-question-header>

        <div class="questionaire-pane-create-question-fill-in-the-blank-field">
          <label>Question type</label>
          <div class="questionaire-pane-create-question-fill-in-the-blank-type-card">
            <div class="questionaire-pane-create-question-fill-in-the-blank-type-icon">U
            </div>
            <div class="questionaire-pane-create-question-fill-in-the-blank-type-copy">
              <div class="questionaire-pane-create-question-fill-in-the-blank-type-title">Fill in the Blank</div>
              <div class="questionaire-pane-create-question-fill-in-the-blank-type-description">Complete missing words</div>
            </div>
            <div class="questionaire-pane-create-question-fill-in-the-blank-type-chevron">
              <icon-lucide-chevron-down></icon-lucide-chevron-down>
            </div>
          </div>
        </div>

        <div class="questionaire-pane-create-question-fill-in-the-blank-field">
          <label>More details <span>(optional)</span></label>
          <textarea class="questionaire-pane-create-question-fill-in-the-blank-input" rows="4" placeholder="Shown after an incorrect answer to explain the concept..." .value=${explanation} @input=${(event: Event) => { this.draftExplanation = (event.currentTarget as HTMLTextAreaElement).value }}></textarea>
        </div>

        <questionaire-pane-create-question-image-upload
          .question=${question}
          .image=${this.draftImage}
          @questionaire-question-image-changed=${(event: CustomEvent<{ image: string }>) => {
            this.draftImage = event.detail.image
            this.emitQuestionChanged()
          }}
        ></questionaire-pane-create-question-image-upload>

        <div class="questionaire-pane-create-question-fill-in-the-blank-field">
          <label>Question</label>
          <questionaire-pane-formatted-text-editor
            class="questionaire-pane-create-question-fill-in-the-blank-textarea"
            placeholder="Type your question here..."
            .value=${title}
            @questionaire-formatted-text-input=${(event: CustomEvent<{ value: string }>) => {
              this.updateQuestionDraftTitle(event.detail.value)
            }}
          ></questionaire-pane-formatted-text-editor>
          <div class="questionaire-pane-create-question-fill-in-the-blank-question-actions">
            <questionaire-pane-formatting-toolbar></questionaire-pane-formatting-toolbar>
            <button
              class="questionaire-pane-create-question-fill-in-the-blank-insert"
              type="button"
              @mousedown=${(event: MouseEvent) => event.preventDefault()}
              @click=${() => this.insertBlank()}
            >
              <span>+</span>
              <span>Insert blank</span>
            </button>
          </div>
          <p class="questionaire-pane-create-question-fill-in-the-blank-note">${blankCount} ${blankCount === 1 ? 'blank' : 'blanks'} detected — fill in the correct answer(s) below</p>
        </div>

        <div class="questionaire-pane-create-question-fill-in-the-blank-field">
          <label>Hint <span>(optional)</span></label>
          <input
            class="questionaire-pane-create-question-fill-in-the-blank-input"
            type="text"
            placeholder="Shown to respondents as a hint..."
            .value=${hint}
            @input=${(event: Event) => {
              this.draftHint = (event.currentTarget as HTMLInputElement).value
            }}
          />
        </div>

        <div class="questionaire-pane-create-question-fill-in-the-blank-field">
          <label>CORRECT ANSWER(S)</label>
          ${answers.slice(0, blankCount).map((answer, index) => html`
            <div class="questionaire-pane-create-question-fill-in-the-blank-answer-row">
              <div class="questionaire-pane-create-question-fill-in-the-blank-answer-badge">
                <span>Blank ${index + 1}</span>
                <solid-ui-combobox
                  class="questionaire-pane-create-question-fill-in-the-blank-response-kind"
                  aria-label=${`Blank ${index + 1} response type`}
                  .value=${responseKinds[index]}
                  @change=${(event: Event) => this.updateResponseKind(index, (event.currentTarget as HTMLElement & { value?: string }).value as 'short-text' | 'long-text')}
                >
                  <solid-ui-combobox-option value="short-text">Short answer</solid-ui-combobox-option>
                  <solid-ui-combobox-option value="long-text">Explanation</solid-ui-combobox-option>
                </solid-ui-combobox>
              </div>
            ${responseKinds[index] === 'long-text'
              ? this.renderExplanationFields(index)
              : html`
                ${this.renderExplanationFields(index, false)}
              `}
            </div>
          `)}
          <div class="questionaire-pane-create-question-fill-in-the-blank-note">
            <icon-lucide-info></icon-lucide-info>
            <span>Answers are checked case-insensitively.</span>
          </div>
        </div>

        ${this.saveError ? html`<p class="questionaire-pane-create-question-fill-in-the-blank-save-error" role="alert">${this.saveError}</p>` : ''}

        <questionaire-pane-create-question-footer
          .points=${String(points)}
          .statusLabel=${this.draftDirty ? 'Changes not saved' : 'Saved'}
          .saveDisabled=${!this.draftDirty}
          .cancelDisabled=${!this.draftDirty}
          .saveLabel=${'Save question'}
          @questionaire-question-footer-points-changed=${(event: CustomEvent<{ points: string }>) => {
            this.draftPoints = event.detail.points
            this.pointsCustomized = true
          }}
          @questionaire-question-footer-save=${() => {
            void this.persistQuestionCard()
          }}
        ></questionaire-pane-create-question-footer>
      </section>
    `
  }
}
