import { html } from 'lit'
import { consume } from '@lit/context'
import { customElement, WebComponent } from 'solid-ui'
import { sym, type NamedNode } from 'rdflib'
import { state } from 'lit/decorators.js'
import styles from './StarterView.styles.css'
import { questionaireContext, type QuestionaireContext } from '../../../context'
import { createQuestionaireLogic } from '../../../service/questionaireLogic'
import { readQuestionValue } from '../../../service/questionAccessors'
import { getQuestionaireCreateQuestionTypesForFormat } from '../question-cards/questionaire-pane-create-question-types'
import { getQuestionnaireFormat } from '../../../service/questionQueries'
import { questionairePredicates } from '../../../service/predicates'
import '~icons/lucide/square-pen'

@customElement('questionaire-pane-create-starter-view')
export default class QuestionairePaneCreateStarterView extends WebComponent {
  static styles = styles

  @consume({ context: questionaireContext, subscribe: true })
  accessor questionaire: QuestionaireContext = undefined as unknown as QuestionaireContext

  @state()
  private accessor sectionRefresh = 0

  private getBaseUrl () {
    const questionaire = this.questionaire ?? { subject: null }
    const subject = questionaire.subject
    if (!subject) {
      return null
    }

    return subject.doc().uri.replace(/index\.ttl$/, '')
  }

  private async createStarterQuestion (questionTypeUri: string, title: string) {
    const questionaire = this.questionaire ?? { store: null, subject: null }
    const store = questionaire.store
    const baseUrl = this.getBaseUrl()
    if (!store || !baseUrl) {
      return
    }

    const questionaireLogic = createQuestionaireLogic(store)
    const format = getQuestionnaireFormat(store, questionaire.subject as NamedNode)
    let sectionUri: string | undefined
    if (format === 'learning-module') {
      const draft = sym(`${baseUrl}draft.ttl`)
      const sections = store.each(draft, questionairePredicates.questionnaire.section, undefined, draft.doc()) as NamedNode[]
      if (sections.length === 0) {
        const result = await questionaireLogic.addLearningSection({
          baseUrl,
          title: '',
          information: ''
        })
        sectionUri = result.section.value
      } else {
        sectionUri = sections[0].value
      }
    }
    const result = await questionaireLogic.addQuestionToQuestionnaire({
      baseUrl,
      title,
      questionTypeUri,
      sectionUri
    })
    this.dispatchEvent(new CustomEvent('questionaire-question-created', {
      bubbles: true,
      composed: true,
      detail: {
        questionUri: result.question.uri,
        questionTypeUri
      }
    }))
  }

  private startLearningModule () {
    this.dispatchEvent(new CustomEvent('questionaire-learning-module-started', {
      bubbles: true,
      composed: true
    }))
  }

  private async updateIntroduction (value: string) {
    const questionaire = this.questionaire ?? { store: null, subject: null }
    const store = questionaire.store
    const baseUrl = this.getBaseUrl()
    if (!store || !baseUrl) {
      return
    }

    const questionaireLogic = createQuestionaireLogic(store)
    await questionaireLogic.updateQuestionnaireDescription({ baseUrl, description: value })
  }

  private async addSection () {
    const store = this.questionaire?.store
    const baseUrl = this.getBaseUrl()
    if (!store || !baseUrl) return
    await createQuestionaireLogic(store).addLearningSection({ baseUrl })
    this.sectionRefresh++
  }

  private async updateSection (section: NamedNode, information: string) {
    const store = this.questionaire?.store
    if (store) await createQuestionaireLogic(store).updateLearningSectionInformation({ section, information })
  }

  render() {
    const questionaire = this.questionaire ?? { store: null, subject: null }
    const store = questionaire.store
    const subject = questionaire.subject

    if (!store || !subject) {
      return html``
    }

    const draft = sym(`${this.getBaseUrl() ?? ''}draft.ttl`)
    const currentIntroduction = readQuestionValue(store, draft, 'description')
    const format = getQuestionnaireFormat(store, subject)
    const availableQuestionTypes = getQuestionaireCreateQuestionTypesForFormat(format)
    const sections = format === 'learning-module'
      ? (store.each(draft, questionairePredicates.questionnaire.section, undefined, draft.doc()) as NamedNode[])
      : []

    return html`
      <section class="questionaire-pane-create-starter-view">
        <div class="questionaire-pane-create-starter-view-card">
          <div class="questionaire-pane-create-starter-view-icon">
            <icon-lucide-square-pen></icon-lucide-square-pen>
          </div>
          <h2>${format === 'learning-module' ? 'Set up your learning module' : 'Start with your first question'}</h2>
          <p>${format === 'learning-module'
            ? 'Add details learners should see before the module, then add a passage before each group of questions.'
            : 'Choose a question type below. You can switch between quiz and survey format at any time without losing your work.'}</p>
          <label class="questionaire-pane-create-starter-view-field">
            <span>${format === 'learning-module' ? 'Overall module details' : 'Introduction or instructions'}</span>
            <textarea
              class="questionaire-pane-create-starter-view-introduction"
              rows="3"
              placeholder=${format === 'learning-module' ? 'Explain the purpose, expectations, or context for the whole module...' : 'Add optional introduction or instructions...'}
              .value=${currentIntroduction}
              @blur=${async (event: Event) => {
                await this.updateIntroduction((event.currentTarget as HTMLTextAreaElement).value)
              }}
            ></textarea>
          </label>
          ${format === 'learning-module' ? html`
            <div class="questionaire-pane-create-starter-view-sections">
              <h3>Question-set reading</h3>
              <p>Add the passage or instructions learners should read before each question set.</p>
              ${sections.map((section, index) => html`
                <label>
                  <span>Question set ${index + 1} reading</span>
                  <textarea rows="3"
                    placeholder="Add the reading or instructions for this question set..."
                    .value=${store.any(section, questionairePredicates.questionnaire.information, undefined, section.doc())?.value ?? ''}
                    @blur=${(event: Event) => void this.updateSection(section, (event.currentTarget as HTMLTextAreaElement).value)}
                  ></textarea>
                </label>
              `)}
              <button type="button" @click=${() => void this.addSection()}>${sections.length ? 'Add another question set' : 'Add first question set'}</button>
            </div>
          ` : ''}
        </div>

        ${format === 'learning-module'
          ? html`
              <div class="questionaire-pane-create-starter-view-passage-action">
                <button type="button" @click=${this.startLearningModule}>
                  <span class="questionaire-pane-create-starter-view-passage-action-icon">+</span>
                  <span>
                    <strong>Create your first passage</strong>
                    <small>Add the passage or text that will introduce your first group of questions.</small>
                  </span>
                </button>
              </div>
            `
          : html`
              <div class="questionaire-pane-create-starter-view-picker">
                <p class="questionaire-pane-create-starter-view-picker-heading">Choose a question type</p>
                <div class="questionaire-pane-create-starter-view-picker-grid">
                  ${availableQuestionTypes.map((questionType) => html`
                    <button
                      class="questionaire-pane-create-starter-view-picker-card ${questionType.accentClass}"
                      type="button"
                      @click=${() => { void this.createStarterQuestion(questionType.questionTypeUri, '') }}
                    >
                      <span class="questionaire-pane-create-starter-view-picker-card-icon">${questionType.label.slice(0, 2)}</span>
                      <span class="questionaire-pane-create-starter-view-picker-card-copy">
                        <span class="questionaire-pane-create-starter-view-picker-card-title">${questionType.label}</span>
                        <span class="questionaire-pane-create-starter-view-picker-card-description">${questionType.description}</span>
                      </span>
                      <span class="questionaire-pane-create-starter-view-picker-card-plus">+</span>
                    </button>
                  `)}
                </div>
              </div>
            `}
      </section>
    `
  }
}
