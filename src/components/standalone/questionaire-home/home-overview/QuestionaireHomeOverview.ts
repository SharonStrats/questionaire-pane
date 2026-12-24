import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { QuestionnaireEntry } from '../../../../standalone/library'
import type { PokemonProgress } from '../../../../service/pokemonProgress'
import type { FriendSummary } from '../QuestionaireFriendsPanel'
import type { StudyDeckSummary } from '../QuestionaireStudyCardsSection'
import infoIcon from '../../../../assets/questionnaire-home/info.svg'

import '../QuestionaireHomeEmptyState'
import '../QuestionaireLearningSpaceHeader'
import '../QuestionaireStudyCrew'
import '../QuestionaireTakeSection'
import '../QuestionaireStudyCardsSection'
import '../QuestionaireFileLibrary'
import 'solid-ui/components/spinner'

@customElement('questionaire-home-overview')
export default class QuestionaireHomeOverview extends WebComponent {
  @property({ attribute: false })
  accessor entries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor quizzesToTake: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor surveysToTake: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor publishedEntries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor quizAverages: Record<string, number> = {}

  @property({ attribute: false })
  accessor studyDecks: StudyDeckSummary[] = []

  @property({ attribute: false })
  accessor friends: FriendSummary[] = []

  @property({ attribute: false })
  accessor pokemonProgress: PokemonProgress | undefined

  @property({ attribute: false })
  accessor liveGameEndpoint = ''

  @property({ attribute: false })
  accessor status = ''

  @property({ attribute: false })
  accessor statusKind: 'info' | 'error' = 'info'

  @property({ type: Boolean })
  accessor workspaceReady = false

  @property({ type: Boolean })
  accessor workspaceCreated = false

  @property({ type: Boolean })
  accessor loadingCreatedQuizzes = false

  @property({ type: Boolean })
  accessor showEmpty = false

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private renderEntries () {
    return html`
      <div class="questionaire-home-lower-grid"><questionaire-study-crew .friends=${this.friends}></questionaire-study-crew></div>
      <questionaire-take-section
        .entries=${this.quizzesToTake}
        .publishedEntries=${this.publishedEntries}
        .quizAverages=${this.quizAverages}
        .liveGameEndpoint=${this.liveGameEndpoint}
      ></questionaire-take-section>
      <questionaire-study-cards-section .decks=${this.studyDecks}></questionaire-study-cards-section>
      <questionaire-take-section
        .entries=${this.surveysToTake}
        .publishedEntries=${this.publishedEntries.filter(entry => entry.kind === 'survey')}
        .quizAverages=${this.quizAverages}
        sectionTitle="Surveys to take"
        sectionDescription="Published surveys ready to start"
        emptyTitle="No surveys are ready yet"
        emptyDescription="Create a survey or ask someone to share one with you."
        .showAll=${true}
      ></questionaire-take-section>
      <questionaire-file-library
        .entries=${this.entries}
        .quizAverages=${this.quizAverages}
      ></questionaire-file-library>
    `
  }

  render () {
    const hasQuizzesToTake = this.quizzesToTake.length > 0
    return html`
      <div class="questionaire-home-overview-content">
        <questionaire-learning-space-header
          .workspaceReady=${this.workspaceReady}
          .showEmpty=${this.showEmpty}
          .pokemonProgress=${this.pokemonProgress}
        ></questionaire-learning-space-header>
        ${this.status && (!this.showEmpty || this.statusKind === 'error')
          ? html`<p class="questionaire-home-status questionaire-home-status--${this.statusKind}">${this.status}</p>`
          : nothing}
        ${!this.showEmpty && this.entries.length ? html`
          <div class="questionaire-home-count">${this.entries.length} questionnaire${this.entries.length === 1 ? '' : 's'}
            <img src=${infoIcon} alt="" aria-hidden="true">
          </div>
        ` : nothing}
        ${this.entries.length === 0 && !hasQuizzesToTake
          ? this.loadingCreatedQuizzes
            ? html`<p role="status" class="questionaire-home-status questionaire-home-loading">
                <solid-ui-spinner label="Preparing your Questionnaires workspace"></solid-ui-spinner>
                <span>Preparing your Questionnaires workspace…</span>
              </p>`
            : html`<questionaire-home-empty-state
                variant="home"
                .workspaceReady=${this.workspaceReady}
                .workspaceCreated=${this.workspaceCreated}
                .pokemonProgress=${this.pokemonProgress}
                .friends=${this.friends}
              ></questionaire-home-empty-state>`
          : this.renderEntries()}
      </div>
    `
  }
}
