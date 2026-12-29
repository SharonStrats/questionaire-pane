import { html, nothing } from 'lit'
import { consume } from '@lit/context'
import { property, state } from 'lit/decorators.js'
import { customElement, showDialog, WebComponent } from 'solid-ui'
import styles from './AreaView.styles.css'
import { questionaireContext, type QuestionaireContext } from '../../../context'
import { createQuestionaireLogic } from '../../../service/questionaireLogic'
import { loadQuestionaireQuestionSummaries, getQuestionnaireFormat, type QuestionaireQuestionSummary } from '../../../service/questionQueries'
import { questionairePredicates } from '../../../service/predicates'
import { sym, type NamedNode } from 'rdflib'
import '../sidebar/Sidebar'
import '../learning-module-sidebar/LearningModuleSidebar'
import type { LearningModuleSectionSummary } from '../learning-module-sidebar/LearningModuleSidebar'
import LearningModuleDeleteDialog from '../learning-module-sidebar/LearningModuleDeleteDialog'
import '../learning-module-passage-setup/LearningModulePassageSetup'
import '../question-cards/dispatcher/Dispatcher'
import { scrollQuestionEditorToTop } from './questionEditorNavigation'
import { error } from '../../../utils/debug'
import { userFacingError } from '../../../utils/errorHandling'
import 'solid-ui/components/error-state'

@customElement('questionaire-pane-create-question-area-view')
export default class QuestionairePaneCreateQuestionAreaView extends WebComponent {
  static styles = styles

  @consume({ context: questionaireContext, subscribe: true })
  accessor questionaire: QuestionaireContext = undefined as unknown as QuestionaireContext

  @state()
  private accessor activeQuestionUri: string | null = null

  @state()
  private accessor activeQuestionTypeUri: string | null = null

  @state()
  private accessor editorDismissed = false

  @state()
  private accessor questionEditorLoading = false

  @state()
  private accessor addQuestionError = ''

  @state()
  private accessor passageError = ''

  @state()
  private accessor questions: QuestionaireQuestionSummary[] = []

  @state()
  private accessor questionsLoading = false

  @state()
  private accessor sections: NamedNode[] = []

  @state()
  private accessor selectedSectionUri: string | null = null

  @state()
  private accessor newSectionInformation = ''

  @state()
  private accessor newSectionTitle = ''

  @state()
  private accessor addingPassage = false

  @state()
  private accessor editingPassageUri: string | null = null

  private questionsRefreshToken = 0
  private questionSelectionToken = 0
  private questionsKey = ''
  private learningSectionRepairKey = ''

  @property({ attribute: false })
  accessor selectedQuestionTypeUri: string | null = null

  @property({ type: Number })
  accessor questionAreaRefreshToken = 0

  private getBaseUrl () {
    const questionaire = this.questionaire ?? { subject: null }
    const subject = questionaire.subject
    if (!subject) {
      return null
    }

    return subject.doc().uri.replace(/index\.ttl$/, '')
  }

  protected willUpdate () {
    const questionaire = this.questionaire ?? { store: null, subject: null }
    const store = questionaire.store
    const subject = questionaire.subject
    if (!store || !subject) {
      this.questions = []
      this.questionsLoading = false
      this.activeQuestionUri = null
      this.activeQuestionTypeUri = null
      this.editorDismissed = false
      this.questionEditorLoading = false
      this.questionsKey = ''
      return
    }

    const nextKey = `${subject.doc().uri}:${getQuestionnaireFormat(store, subject)}:${this.questionAreaRefreshToken}`
    if (nextKey !== this.questionsKey) {
      this.questionsKey = nextKey
      void this.refreshQuestions()
    }
  }

  private async refreshQuestions () {
    const questionaire = this.questionaire ?? { store: null, subject: null }
    const store = questionaire.store
    const subject = questionaire.subject
    if (!store || !subject) {
      return
    }

    const refreshToken = ++this.questionsRefreshToken
    this.questionsLoading = true

    let questions: QuestionaireQuestionSummary[] = []
    try {
      questions = await loadQuestionaireQuestionSummaries(store, subject)
    } catch (loadError) {
      error('Unable to load questionnaire questions', loadError)
      if (refreshToken === this.questionsRefreshToken) {
        this.questionsLoading = false
      }
      return
    }
    if (refreshToken !== this.questionsRefreshToken) {
      return
    }

    this.questions = questions
    const draft = sym(`${this.getBaseUrl() ?? ''}draft.ttl`)
    const nextSections = getQuestionnaireFormat(store, subject) === 'learning-module'
      ? store.each(draft, questionairePredicates.questionnaire.section, undefined, draft.doc()) as NamedNode[]
      : []
    this.sections = nextSections
    const leadingSection = nextSections[0]
    const firstPopulatedSection = nextSections.find((section) =>
      Boolean(
        store.any(section, questionairePredicates.questionnaire.title, undefined, section.doc())?.value?.trim() ||
        store.any(section, questionairePredicates.questionnaire.information, undefined, section.doc())?.value?.trim()
      )
    )
    const repairKey = leadingSection && firstPopulatedSection && leadingSection !== firstPopulatedSection
      ? `${leadingSection.value}:${firstPopulatedSection.value}`
      : ''
    if (
      getQuestionnaireFormat(store, subject) === 'learning-module' &&
      leadingSection &&
      firstPopulatedSection &&
      leadingSection === nextSections[0] &&
      questions.some((question) => question.sectionUri === leadingSection.value) &&
      !store.any(leadingSection, questionairePredicates.questionnaire.title, undefined, leadingSection.doc()) &&
      !store.any(leadingSection, questionairePredicates.questionnaire.information, undefined, leadingSection.doc()) &&
      this.learningSectionRepairKey !== repairKey
    ) {
      this.learningSectionRepairKey = repairKey
      await createQuestionaireLogic(store).repairLeadingLearningSection({
        baseUrl: this.getBaseUrl() ?? '',
        target: leadingSection,
        source: firstPopulatedSection
      })
      await this.refreshQuestions()
      return
    }
    this.learningSectionRepairKey = repairKey
    if (!this.selectedSectionUri || !nextSections.some((section) => section.value === this.selectedSectionUri)) {
      this.selectedSectionUri = nextSections[0]?.value ?? null
    }
    this.questionsLoading = false

    if (questions.length === 0) {
      this.activeQuestionUri = null
      this.activeQuestionTypeUri = null
      this.editorDismissed = false
      this.questionEditorLoading = false
      return
    }

    if (!this.activeQuestionUri || !questions.some((question) => question.question.uri === this.activeQuestionUri)) {
      if (!this.editorDismissed) {
        this.activeQuestionUri = questions[0].question.uri
        this.activeQuestionTypeUri = questions[0].typeUri ?? null
      }
    }

    if (!this.activeQuestionTypeUri) {
      this.activeQuestionTypeUri = this.selectedQuestionTypeUri ?? questions[0].typeUri ?? null
    }
  }

  private async addQuestion (questionTypeUri: string, title: string) {
    const questionaire = this.questionaire ?? { store: null, subject: null }
    const store = questionaire.store
    const baseUrl = this.getBaseUrl()
    if (!store || !baseUrl) {
      return
    }

    // Remove the previous editor before mounting the new one. Question URIs can
    // be reused after deleting the last question, so retaining the element
    // could also retain its in-memory draft state.
    this.activeQuestionUri = null
    this.activeQuestionTypeUri = null
    this.editorDismissed = true
    await this.updateComplete

    const questionaireLogic = createQuestionaireLogic(store)
    const subject = questionaire.subject
    if (!subject) {
      return
    }
    const format = getQuestionnaireFormat(store, subject)
    if (format === 'learning-module' && !this.selectedSectionUri && this.sections.length > 0) {
      this.selectedSectionUri = this.sections[0].value
    }
    if (format === 'learning-module' && !this.selectedSectionUri) {
      const section = await questionaireLogic.addLearningSection({ baseUrl })
      this.selectedSectionUri = section.section.value
      await this.refreshQuestions()
    }
    const result = await questionaireLogic.addQuestionToQuestionnaire({
      baseUrl,
      title,
      questionTypeUri,
      sectionUri: this.selectedSectionUri ?? undefined
    })
    this.activeQuestionUri = result.question.uri
    this.activeQuestionTypeUri = questionTypeUri
    this.editorDismissed = false
    await this.refreshQuestions()
    if (format === 'learning-module') this.closePassageEditor()
    await this.updateComplete
    scrollQuestionEditorToTop(this.renderRoot)
  }

  private handleQuestionUpdated (_event: CustomEvent<{ questionUri: string }>) {
    void this.refreshQuestions()
  }

  private async handleSidebarAddQuestion (event: CustomEvent<{ questionTypeUri?: string }>) {
    const questionTypeUri = event.detail.questionTypeUri
    if (!questionTypeUri) {
      return
    }

    this.addQuestionError = ''
    try {
      await this.addQuestion(questionTypeUri, '')
    } catch (caught) {
      this.addQuestionError = userFacingError(
        caught,
        'Unable to add this question. Please try again.',
        'Unable to add questionnaire question.'
      )
    }
  }

  private async handleSidebarSelection (event: CustomEvent<{ questionUri: string }>) {
    const selectionToken = ++this.questionSelectionToken
    this.questionEditorLoading = true
    this.activeQuestionUri = null
    this.activeQuestionTypeUri = null
    await this.updateComplete
    if (selectionToken !== this.questionSelectionToken) return

    this.activeQuestionUri = event.detail.questionUri
    const selectedQuestion = this.questions.find((question) => question.question.uri === event.detail.questionUri)
    this.activeQuestionTypeUri = selectedQuestion?.typeUri ?? null
    if (this.addingPassage || this.editingPassageUri) this.closePassageEditor()
    this.editorDismissed = false
    this.questionEditorLoading = false
  }

  private handleQuestionDeleted (event: CustomEvent<{ questionUri: string }>) {
    const deletedQuestionUri = event.detail.questionUri
    if (this.activeQuestionUri === deletedQuestionUri) {
      this.activeQuestionUri = null
      this.activeQuestionTypeUri = null
      this.editorDismissed = false
    }
    void this.refreshQuestions()
  }

  private handleQuestionSaved (event: CustomEvent<{ questionUri: string }>) {
    this.activeQuestionUri = null
    this.activeQuestionTypeUri = null
    this.editorDismissed = true
    void this.refreshQuestions()
  }

  private handleQuestionCancelled (event: CustomEvent<{ questionUri: string }>) {
    if (this.activeQuestionUri !== event.detail.questionUri) {
      return
    }

    this.activeQuestionUri = null
    this.activeQuestionTypeUri = null
    this.editorDismissed = true
  }

  private async addSection (title = '', information = '') {
    const store = this.questionaire?.store
    const baseUrl = this.getBaseUrl()
    if (!store || !baseUrl) return
    this.passageError = ''
    try {
      const result = await createQuestionaireLogic(store).addLearningSection({ baseUrl, title, information })
      this.selectedSectionUri = result.section.value
      this.activeQuestionUri = null
      this.activeQuestionTypeUri = null
      this.editorDismissed = true
      await this.refreshQuestions()
      this.closePassageEditor()
    } catch (caught) {
      this.passageError = userFacingError(caught, 'Unable to add this passage. Please try again.', 'Unable to add learning-module passage.')
    }
  }

  private startAddingPassage () {
    this.passageError = ''
    this.editingPassageUri = null
    this.newSectionTitle = ''
    this.newSectionInformation = ''
    this.addingPassage = true
  }

  private closePassageEditor () {
    this.addingPassage = false
    this.editingPassageUri = null
    this.newSectionTitle = ''
    this.newSectionInformation = ''
    this.passageError = ''
  }

  private editPassage (sectionUri: string) {
    this.passageError = ''
    const store = this.questionaire?.store
    const section = this.sections.find(candidate => candidate.value === sectionUri)
    if (!store || !section) return
    this.selectedSectionUri = sectionUri
    this.newSectionTitle = store.any(section, questionairePredicates.questionnaire.title, undefined, section.doc())?.value ?? ''
    this.newSectionInformation = store.any(section, questionairePredicates.questionnaire.information, undefined, section.doc())?.value ?? ''
    this.editingPassageUri = sectionUri
    this.addingPassage = false
  }

  private async updatePassage (title: string, information: string) {
    const store = this.questionaire?.store
    const section = this.sections.find(candidate => candidate.value === this.editingPassageUri)
    if (!store || !section) return
    this.passageError = ''
    try {
      await createQuestionaireLogic(store).updateLearningSection({ section, title, information })
      this.closePassageEditor()
      await this.refreshQuestions()
    } catch (caught) {
      this.passageError = userFacingError(caught, 'Unable to save this passage. Please try again.', 'Unable to save learning-module passage.')
    }
  }

  private async deletePassage (sectionUri: string) {
    const store = this.questionaire?.store
    const baseUrl = this.getBaseUrl()
    const section = this.sections.find(candidate => candidate.value === sectionUri)
    if (!store || !baseUrl || !section) return
    await createQuestionaireLogic(store).deleteLearningSection({ baseUrl, section })
    if (this.selectedSectionUri === sectionUri) {
      this.selectedSectionUri = null
      this.activeQuestionUri = null
      this.activeQuestionTypeUri = null
      this.editorDismissed = false
    }
    this.editingPassageUri = null
    this.addingPassage = false
    await this.refreshQuestions()
  }

  private confirmDeletePassage (event: CustomEvent<{ sectionUri: string, sectionTitle?: string }>) {
    const section = this.sections.find(candidate => candidate.value === event.detail.sectionUri)
    if (!section) return
    showDialog<LearningModuleDeleteDialog>(LearningModuleDeleteDialog, {
      props: {
        sectionTitle: event.detail.sectionTitle ?? '',
        onConfirm: () => this.deletePassage(event.detail.sectionUri)
      }
    })
  }

  render() {
    const questions = this.questions
    const activeQuestion = this.editorDismissed
      ? null
      : (questions.find((question) => question.question.uri === this.activeQuestionUri) ?? questions[0] ?? null)
    const format = this.questionaire?.store && this.questionaire.subject
      ? getQuestionnaireFormat(this.questionaire.store, this.questionaire.subject)
      : 'quiz'
    const store = this.questionaire?.store
    const showLearningSetup = format === 'learning-module' &&
      this.sections.length === 0 &&
      this.questions.length === 0 &&
      !this.activeQuestionUri
    const showLearningPassageEditor = format === 'learning-module' && (showLearningSetup || this.addingPassage || this.editingPassageUri !== null)
    const learningSections: LearningModuleSectionSummary[] = store && format === 'learning-module'
      ? this.sections.map(section => ({
          uri: section.value,
          title: store.any(section, questionairePredicates.questionnaire.title, undefined, section.doc())?.value ?? '',
          information: store.any(section, questionairePredicates.questionnaire.information, undefined, section.doc())?.value ?? '',
        }))
      : []
    const learningSidebar = html`
      <questionaire-pane-create-learning-module-sidebar
        .questions=${showLearningSetup ? [] : questions}
        .sections=${learningSections}
        .selectedQuestionUri=${activeQuestion?.question.uri ?? null}
        @questionaire-question-selected=${this.handleSidebarSelection}
        @questionaire-add-question=${(event: CustomEvent<{ questionTypeUri?: string }>) => { void this.handleSidebarAddQuestion(event) }}
        @questionaire-learning-passage-add=${this.startAddingPassage}
        @questionaire-learning-passage-delete=${(event: CustomEvent<{ sectionUri: string, sectionTitle?: string }>) => {
          this.confirmDeletePassage(event)
        }}
        @questionaire-learning-passage-selected=${(event: CustomEvent<{ sectionUri: string }>) => {
          this.editPassage(event.detail.sectionUri)
        }}
      ></questionaire-pane-create-learning-module-sidebar>
    `

    return html`
      <div class="questionaire-pane-create-question-area-view">
        ${showLearningPassageEditor
          ? html`
              ${learningSidebar}
              <questionaire-pane-create-learning-module-passage-setup
                .title=${this.newSectionTitle}
                .information=${this.newSectionInformation}
                .heading=${showLearningSetup ? 'Start with your first passage' : this.editingPassageUri ? 'Edit passage' : 'Add another passage'}
                .submitLabel=${showLearningSetup ? 'Create first question set' : this.editingPassageUri ? 'Save changes' : 'Save passage'}
                @questionaire-learning-passage-title-changed=${(event: CustomEvent<{ title: string }>) => {
                  this.newSectionTitle = event.detail.title
                }}
                @questionaire-learning-passage-changed=${(event: CustomEvent<{ information: string }>) => {
                  this.newSectionInformation = event.detail.information
                }}
                @questionaire-learning-passage-submitted=${(event: CustomEvent<{ title: string, information: string }>) => {
                  if (this.editingPassageUri) {
                    void this.updatePassage(event.detail.title, event.detail.information)
                  } else {
                    void this.addSection(event.detail.title, event.detail.information)
                  }
                }}
              ></questionaire-pane-create-learning-module-passage-setup>
            `
          : format === 'learning-module'
          ? html`
              ${learningSidebar}
            `
          : html`
              <questionaire-pane-create-sidebar
                .questions=${questions}
                .format=${format}
                .selectedQuestionUri=${activeQuestion?.question.uri ?? null}
                @questionaire-question-selected=${this.handleSidebarSelection}
                @questionaire-add-question=${(event: CustomEvent<{ questionTypeUri?: string }>) => { void this.handleSidebarAddQuestion(event) }}
              ></questionaire-pane-create-sidebar>
            `}
        ${this.addQuestionError
          ? html`<solid-ui-error-state title="Unable to add question" message=${this.addQuestionError}></solid-ui-error-state>`
          : this.passageError
            ? html`<solid-ui-error-state title="Unable to save passage" message=${this.passageError}></solid-ui-error-state>`
          : nothing}
        ${showLearningPassageEditor ? '' : html`
          <div class="questionaire-pane-create-question-area-view-editor">
            <div class="questionaire-pane-create-question-area-view-editor-card">
              ${this.questionEditorLoading || (this.questionsLoading && questions.length === 0)
                ? html`
                    <div class="questionaire-pane-create-question-area-view-loading" role="status">
                      <span class="questionaire-pane-create-question-area-view-spinner" aria-hidden="true"></span>
                      <span>Loading questions…</span>
                    </div>
                  `
                : activeQuestion
                ? html`
                    <questionaire-pane-create-question-dispatcher
                      .question=${activeQuestion.question}
                      .questionTypeUri=${this.activeQuestionTypeUri ?? activeQuestion.typeUri ?? null}
                      @questionaire-question-updated=${this.handleQuestionUpdated}
                      @questionaire-question-deleted=${this.handleQuestionDeleted}
                      @questionaire-question-saved=${this.handleQuestionSaved}
                      @questionaire-question-cancelled=${this.handleQuestionCancelled}
                    ></questionaire-pane-create-question-dispatcher>
                  `
                : format === 'learning-module' && this.selectedSectionUri &&
                  !questions.some(question => question.sectionUri === this.selectedSectionUri)
                  ? html`<p>Use Add question to add a question to this passage.</p>`
                  : nothing}
            </div>
          </div>
        `}
      </div>
    `
  }
}
