import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { QuestionnaireEntry } from '../../../standalone/library'
import type { PokemonProgress } from '../../../service/pokemonProgress'

import './my-questionnaires/QuestionaireMyQuestionnaires'
import './QuestionaireLearningSpaceHeader'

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
    `
  }
}
