import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import type { QuestionnaireEntry } from '../../../standalone/library'
import type { PokemonProgress } from '../../../service/pokemonProgress'
import type { StudyModuleEntry } from '../../../service/studyModulePersistence'
import type { WritingPracticeEntry } from '../../../service/englishPracticePersistence'
import type { StudyModuleProgress } from '../../../service/studyModuleProgress'
import type { WorkspaceDocument } from '../../../service/workspaceDocuments'

import './my-questionnaires/QuestionaireMyQuestionnaires'
import './QuestionaireLearningSpaceHeader'
import './study-module/QuestionaireStudyModules'

@customElement('questionaire-content-studio-home')
export default class QuestionaireContentStudioHome extends WebComponent {
  @property({ attribute: false })
  accessor entries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor quizAverages: Record<string, number> = {}

  @property({ type: Boolean })
  accessor loadingCreatedQuizzes = false

  @property({ type: String })
  accessor status = ''

  @property({ type: String })
  accessor statusKind: 'info' | 'error' = 'info'

  @property({ type: Boolean })
  accessor workspaceReady = false

  @property({ type: Boolean })
  accessor workspaceCreated = false

  @property({ attribute: false })
  accessor pokemonProgress: PokemonProgress | undefined

  @property({ attribute: false })
  accessor studyModules: StudyModuleEntry[] = []

  @property({ type: Boolean })
  accessor loadingStudyModules = false

  @property({ attribute: false })
  accessor writingPracticeEntries: WritingPracticeEntry[] = []

  @property({ attribute: false })
  accessor documents: WorkspaceDocument[] = []

  @property({ attribute: false })
  accessor store: LiveStore | null = null

  @property({ attribute: false })
  accessor user: NamedNode | null = null

  @property({ attribute: false })
  accessor workspaceUrl = ''

  @property({ attribute: false })
  accessor studyModuleProgress: Record<string, StudyModuleProgress> = {}

  protected createRenderRoot (): HTMLElement {
    return this
  }

  render () {
    return html`
      <questionaire-learning-space-header
        .workspaceReady=${this.workspaceReady}
        .showEmpty=${false}
        .pokemonProgress=${this.pokemonProgress}
        .showCreateQuestionnaire=${true}
        .showCreateWritingPractice=${true}
        .showCreateStudyModule=${true}
        .showPokemon=${false}
        kicker="Your content studio"
        description="Create questionnaires, organise your content, and prepare learning materials for learners."
      ></questionaire-learning-space-header>
      <questionaire-my-questionnaires
        .entries=${this.entries}
        .quizAverages=${this.quizAverages}
        .loadingCreatedQuizzes=${this.loadingCreatedQuizzes}
        .status=${this.status}
        .statusKind=${this.statusKind}
        .showCreateQuestionnaire=${false}
      ></questionaire-my-questionnaires>
      <questionaire-study-modules
        .modules=${this.studyModules}
        .loading=${this.loadingStudyModules}
        .entries=${this.entries}
        .writingEntries=${this.writingPracticeEntries}
        .documents=${this.documents}
        .store=${this.store}
        .user=${this.user}
        .workspaceUrl=${this.workspaceUrl}
        .progress=${this.studyModuleProgress}
        .creator=${true}
        .showHero=${false}
      ></questionaire-study-modules>
    `
  }
}
