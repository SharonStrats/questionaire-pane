import { html, nothing } from 'lit'
import { state } from 'lit/decorators.js'
import { property } from 'lit/decorators.js'
import { customElement, showDialog, WebComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import type { QuestionnaireAccessRequestNotification, QuestionnaireEntry, SharedQuestionnaireEntry, SharedStudyDeckEntry } from '../../../standalone/library'
import styles from './QuestionaireHome.styles.css'
import './QuestionaireInboxDetail'
import './QuestionaireInboxPage'
import './QuestionaireFriendsPanel'
import './QuestionaireSidebar'
import './QuestionaireHomeAccessActions'
import './QuestionaireHomeEmptyState'
import './QuestionaireStudyCrew'
import './QuestionaireStudyCardsSection'
import './QuestionaireHomeHeader'
import './QuestionaireTakeSection'
import './QuestionaireFileLibrary'
import './QuestionaireInboxPanel'
import './QuestionaireQuizRow'
import './QuestionaireLearningSpaceHeader'
import './QuestionaireResultsPage'
import '../questionaire-tracker/QuestionaireTracker'
import QuestionaireTrackerAddDialog from '../questionaire-tracker/QuestionaireTrackerAddDialog'
import type { InboxItem } from './inboxTypes'
import { buildInboxItems } from './buildInboxItems'
import { getInboxCounts } from './inboxCounts'
import type { FriendSearchResult, FriendSummary } from './QuestionaireFriendsPanel'
import type { QuestionaireSidebarSelection } from './QuestionaireSidebar'
import type { StudyDeckSummary } from './QuestionaireStudyCardsSection'
import type { HomeSection } from './homeNavigation'
import infoIcon from '../../../assets/questionnaire-home/info.svg'
import type { PokemonProgress } from '../../../service/pokemonProgress'
import type { ChatInboxNotification } from '../../../service/chatNotifications'
import type { FriendConversation } from '../../../service/friendChatClient'

import 'solid-ui/components/account'
import 'solid-ui/components/button'
import 'solid-ui/components/menu'
import 'solid-ui/components/menu-item'
import 'solid-ui/components/spinner'
import 'solid-ui/components/provider'
import '~icons/lucide/share-2'

@customElement('questionaire-home')
export default class QuestionaireHome extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor entries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor publishedEntries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor publishedAccessReady = true

  @property({ type: Boolean })
  accessor loadingCreatedQuizzes = false

  @property({ type: Boolean })
  accessor loadingInbox = false

  @property({ type: Boolean })
  accessor addingShared = false

  @property({ attribute: false })
  accessor savedEntries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor sharedEntries: SharedQuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor section: HomeSection = 'mine'

  @property({ attribute: false })
  accessor workspaceReady = false

  @state()
  accessor workspaceCreated = false

  @property({ attribute: false })
  accessor status = ''

  @property({ attribute: false })
  accessor statusKind: 'info' | 'error' = 'info'

  @property({ attribute: false })
  accessor liveGameEndpoint = ''

  @property({ attribute: false })
  accessor friendCount = 0

  @property({ attribute: false })
  accessor friends: FriendSummary[] = []

  @property({ attribute: false })
  accessor friendSearchResults: FriendSearchResult[] = []

  @property({ attribute: false })
  accessor friendSearchStatus = ''

  @property({ attribute: false })
  accessor chatUnread = 0

  @property({ attribute: false })
  accessor chatInboxNotifications: ChatInboxNotification[] = []

  @property({ attribute: false })
  accessor chatConversations: FriendConversation[] = []

  @property({ attribute: false })
  accessor chatSenderNames: Record<string, string> = {}

  @property({ attribute: false })
  accessor chatInboxUnread = 0

  @property({ attribute: false })
  accessor chatInboxStatus = ''

  @property({ attribute: false })
  accessor accessRequestNotifications: QuestionnaireAccessRequestNotification[] = []

  @property({ attribute: false })
  accessor resultsUser: NamedNode | null = null

  @property({ attribute: false })
  accessor store: LiveStore | null = null

  @property({ attribute: false })
  accessor pokemonProgress: PokemonProgress | undefined

  @property({ attribute: false })
  accessor quizAverages: Record<string, number> = {}

  @property({ attribute: false })
  accessor studyDecks: StudyDeckSummary[] = []

  @property({ attribute: false })
  accessor sharedStudyDecks: SharedStudyDeckEntry[] = []

  @state()
  private accessor friendsOpen = false

  @state()
  private accessor activeNav: 'home' | 'friends' | 'inbox' | 'quizzes' | 'study-cards' | 'questionnaires' | 'surveys' | 'results' | 'tracker' = 'home'

  @state()
  private accessor inboxOpen = false

  @state()
  private accessor searchQuery = ''

  private dispatchAction (name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, {
      bubbles: true,
      composed: true,
      detail
    }))
  }

  private get quizzesToTake (): QuestionnaireEntry[] {
    return this.publishedEntriesToTake('quiz')
  }

  private get surveysToTake (): QuestionnaireEntry[] {
    return this.publishedEntriesToTake('survey')
  }

  private publishedEntriesToTake (kind: QuestionnaireEntry['kind']): QuestionnaireEntry[] {
    const query = this.searchQuery.trim().toLocaleLowerCase()
    // Only published versions can be taken; unpublished source files are
    // listed in the questionnaire file library instead.
    const available = this.publishedEntries.filter(entry => entry.kind === kind)
    const matchesSearch = (entry: QuestionnaireEntry) =>
      !query || `${entry.title} ${entry.description ?? ''}`.toLocaleLowerCase().includes(query)
    const storedSharedEntries = this.sharedEntries
      .filter(entry => entry.kind === kind && entry.stored && !entry.unavailableReason)
    return [...new Map(
      [...available, ...this.savedEntries.filter(entry => entry.kind === kind), ...storedSharedEntries]
        .filter(matchesSearch)
        .map(entry => [entry.subject.uri, entry])
    ).values()]
  }

  private get sharedItemsToAddCount (): number {
    return this.sharedEntries.filter(entry => entry.notification && !entry.stored && !entry.unavailableReason).length +
      this.sharedStudyDecks.filter(deck => !deck.stored && !deck.unavailableReason).length
  }

  private get inboxItems (): InboxItem[] {
    return buildInboxItems({
      chatInboxNotifications: this.chatInboxNotifications,
      entries: this.sharedEntries,
      sharedStudyDecks: this.sharedStudyDecks,
      accessRequestNotifications: this.accessRequestNotifications,
      dispatchAction: (name, detail) => this.dispatchAction(name, detail)
    })
  }

  private get filteredEntries (): QuestionnaireEntry[] {
    const query = this.searchQuery.trim().toLocaleLowerCase()
    if (!query) return this.entries
    return this.entries.filter(entry =>
      `${entry.title} ${entry.description ?? ''}`.toLocaleLowerCase().includes(query)
    )
  }

  private get inboxCounts () {
    return getInboxCounts({
      chatInboxNotifications: this.chatInboxNotifications,
      sharedEntries: this.sharedEntries,
      sharedStudyDecks: this.sharedStudyDecks,
      accessRequestNotifications: this.accessRequestNotifications
    })
  }

  private handleSidebarSelection (event: CustomEvent<QuestionaireSidebarSelection>): void {
    const { nav, activity } = event.detail
    if (nav === 'home') {
      this.activeNav = 'home'
      this.section = 'mine'
      this.dispatchAction('questionaire-home-scroll-top')
    } else if (nav === 'friends') {
      this.activeNav = 'friends'
      this.friendsOpen = true
      this.dispatchAction('questionaire-home-open-friends')
    } else if (nav === 'inbox') {
      this.activeNav = 'inbox'
      this.section = 'shared'
      this.dispatchAction('questionaire-home-refresh-inbox')
    } else if (nav === 'quizzes') {
      this.activeNav = 'quizzes'
      this.section = 'mine'
    } else if (nav === 'study-cards') {
      this.activeNav = 'study-cards'
      this.section = 'mine'
    } else if (nav === 'questionnaires') {
      this.activeNav = 'questionnaires'
      this.section = 'mine'
    } else if (nav === 'surveys') {
      this.activeNav = 'surveys'
      this.section = 'mine'
    } else if (nav === 'results') {
      this.activeNav = 'results'
      this.section = 'mine'
    } else if (nav === 'tracker') {
      this.activeNav = 'tracker'
      this.section = 'mine'
    } else if (activity) {
      this.dispatchAction('questionaire-home-open-english', activity)
    }
  }

  private renderMyQuizzesView () {
    return html`
      <section class="questionaire-home-my-quizzes">
        <div class="questionaire-home-my-quizzes-heading">
          <span class="questionaire-home-kicker">Your learning space</span>
          <h1>My quizzes</h1>
          <p>Quizzes shared with you and ready for learning.</p>
          <solid-ui-button variant="primary"
            @click=${() => this.dispatchAction('questionaire-home-create', { format: 'quiz' })}>
            <icon-lucide-square-pen slot="left-icon" aria-hidden="true"></icon-lucide-square-pen>
            Create Quiz
          </solid-ui-button>
          ${this.publishedEntries.length ? html`
            <solid-ui-button class="questionaire-home-manage-access" variant="primary"
              ?disabled=${!this.publishedAccessReady}
              @click=${() => this.dispatchAction('questionaire-home-manage-access')}>
            <icon-lucide-share-2 slot="left-icon" aria-hidden="true"></icon-lucide-share-2>
              Grant Quiz Access
            </solid-ui-button>
            ${!this.publishedAccessReady ? html`<p role="status">Checking published quizzes...</p>` : nothing}
          ` : nothing}
        </div>
        ${this.status ? html`<p class="questionaire-home-status questionaire-home-status--${this.statusKind}">${this.status}</p>` : nothing}
        ${this.loadingCreatedQuizzes ? html`<p role="status" class="questionaire-home-status questionaire-home-loading">
          <solid-ui-spinner label="Loading quizzes you created"></solid-ui-spinner>
          <span>Loading quizzes you created…</span>
        </p>` : nothing}
        <questionaire-take-section
          .entries=${this.quizzesToTake}
          .publishedEntries=${this.publishedEntries}
          .quizAverages=${this.quizAverages}
          .liveGameEndpoint=${this.liveGameEndpoint}
          .showTrackerAction=${true}
          .showAll=${true}
          @questionaire-home-add-to-tracker=${(event: CustomEvent<QuestionnaireEntry>) => this.openTrackerDialog(event.detail)}
        ></questionaire-take-section>
      </section>
    `
  }

  private openTrackerDialog (entry: QuestionnaireEntry): void {
    if (!this.store || !this.resultsUser) return
    showDialog<QuestionaireTrackerAddDialog>(QuestionaireTrackerAddDialog, {
      props: {
        entry,
        store: this.store,
        user: this.resultsUser,
        onSaved: () => this.dispatchAction('questionaire-home-tracker-updated')
      }
    })
  }

  private renderMyStudyCardsView () {
    return html`
      <section class="questionaire-home-my-quizzes">
        <div class="questionaire-home-my-quizzes-heading">
          <span class="questionaire-home-kicker">Your learning space</span>
          <h1>My study cards</h1>
          <p>Study sets generated from your notes and documents.</p>
          <solid-ui-button variant="primary"
            @click=${() => this.dispatchAction('questionaire-home-generate-cards')}>
            <icon-lucide-file-text slot="left-icon" aria-hidden="true"></icon-lucide-file-text>
            Generate Study Cards
          </solid-ui-button>
        </div>
        ${this.status ? html`<p class="questionaire-home-status questionaire-home-status--${this.statusKind}">${this.status}</p>` : nothing}
        <questionaire-study-cards-section .decks=${this.studyDecks}></questionaire-study-cards-section>
      </section>
    `
  }

  private renderMyQuestionnairesView () {
    return html`
      <section class="questionaire-home-my-quizzes">
        <div class="questionaire-home-my-quizzes-heading">
          <span class="questionaire-home-kicker">Your learning space</span>
          <h1>My questionnaires</h1>
          <p>Questionnaires you create and manage, including quizzes and surveys.</p>
          <solid-ui-button variant="primary"
            @click=${() => this.dispatchAction('questionaire-home-create', { format: 'quiz' })}>
            <icon-lucide-square-pen slot="left-icon" aria-hidden="true"></icon-lucide-square-pen>
            Create Questionnaire
          </solid-ui-button>
        </div>
        ${this.status ? html`<p class="questionaire-home-status questionaire-home-status--${this.statusKind}">${this.status}</p>` : nothing}
        ${this.filteredEntries.length
          ? html`<questionaire-file-library
              .entries=${this.filteredEntries}
              .quizAverages=${this.quizAverages}
            ></questionaire-file-library>`
          : this.loadingCreatedQuizzes
            ? html`<p role="status" class="questionaire-home-status questionaire-home-loading">
              <solid-ui-spinner label="Loading quizzes you created"></solid-ui-spinner>
              <span>Loading quizzes you created…</span>
            </p>`
            : html`<questionaire-home-empty-state variant="library"></questionaire-home-empty-state>`}
      </section>
    `
  }

  private renderMySurveysView () {
    return html`
      <section class="questionaire-home-my-quizzes">
        <div class="questionaire-home-my-quizzes-heading">
          <span class="questionaire-home-kicker">Your learning space</span>
          <h1>My surveys</h1>
          <p>Surveys you create and manage for responses.</p>
          <solid-ui-button variant="primary"
            @click=${() => this.dispatchAction('questionaire-home-create', { format: 'survey' })}>
            <icon-lucide-square-pen slot="left-icon" aria-hidden="true"></icon-lucide-square-pen>
            Create Survey
          </solid-ui-button>
        </div>
        ${this.status ? html`<p class="questionaire-home-status questionaire-home-status--${this.statusKind}">${this.status}</p>` : nothing}
        <questionaire-take-section
          .entries=${this.surveysToTake}
          .publishedEntries=${this.publishedEntries.filter(entry => entry.kind === 'survey')}
          .quizAverages=${this.quizAverages}
          .liveGameEndpoint=${this.liveGameEndpoint}
          sectionTitle="Surveys to take"
          sectionDescription="Published surveys ready to start"
          emptyTitle="No surveys are ready yet"
          emptyDescription="Create a survey or ask someone to share one with you."
          .showAll=${true}
        ></questionaire-take-section>
      </section>
    `
  }

  private renderEntries (entries: QuestionnaireEntry[]) {
    const quizzesToTake = this.quizzesToTake
    return html`
      <div class="questionaire-home-lower-grid"><questionaire-study-crew .friends=${this.friends}></questionaire-study-crew></div>
      <questionaire-take-section
        .entries=${quizzesToTake}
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
        .entries=${entries}
        .quizAverages=${this.quizAverages}
      ></questionaire-file-library>
    `
  }

  private renderFriendsPanel () {
    if (!this.friendsOpen) return nothing
    return html`
      <questionaire-friends-panel
        .friends=${this.friends}
        .searchResults=${this.friendSearchResults}
        .searchStatus=${this.friendSearchStatus}
        @questionaire-home-close-friends=${() => { this.friendsOpen = false }}
      ></questionaire-friends-panel>
    `
  }

  render () {
    const showingShared = this.section === 'shared'
    const showingMyQuizzes = !showingShared && this.activeNav === 'quizzes'
    const showingMyStudyCards = !showingShared && this.activeNav === 'study-cards'
    const showingMyQuestionnaires = !showingShared && this.activeNav === 'questionnaires'
    const showingMySurveys = !showingShared && this.activeNav === 'surveys'
    const showingResults = !showingShared && this.activeNav === 'results'
    const showingTracker = !showingShared && this.activeNav === 'tracker'
    const entries = showingShared ? this.sharedEntries : this.filteredEntries
    const hasQuizzesToTake = !showingShared && this.quizzesToTake.length > 0
    const showEmptyHome = !showingShared && !showingMyQuizzes && entries.length === 0 && !hasQuizzesToTake
    const inboxCount = this.inboxCounts.unreadTotal
    return html`
      <div class="questionaire-home-shell questionaire-home-shell--redesigned">
        <questionaire-sidebar
          .activeNav=${this.activeNav}
          .showingShared=${showingShared}
          .friendCount=${this.friendCount}
          .unreadCount=${inboxCount}
          .currentStreak=${this.pokemonProgress?.currentStreak ?? 0}
          @questionaire-sidebar-select=${this.handleSidebarSelection}
        ></questionaire-sidebar>
        <div class="questionaire-home-page">
          <questionaire-home-header
            .searchQuery=${this.searchQuery}
            .friendCount=${this.friendCount}
            .inboxCount=${inboxCount}
            .chatUnread=${this.chatUnread}
            @questionaire-home-search=${(event: CustomEvent<string>) => { this.searchQuery = event.detail }}
            @questionaire-home-open-friends=${() => { this.friendsOpen = true; this.dispatchAction('questionaire-home-open-friends') }}
            @questionaire-home-refresh-inbox=${() => { this.inboxOpen = true; this.dispatchAction('questionaire-home-refresh-inbox') }}
          ></questionaire-home-header>
          <main class="questionaire-home-main">
            <div class="questionaire-home-content">
            ${!showingShared && !showingMyQuizzes ? html`
              <questionaire-home-access-actions
                .sharedCount=${this.sharedItemsToAddCount}
                .addingShared=${this.addingShared}
              ></questionaire-home-access-actions>
            ` : nothing}
            ${showingResults ? html`<questionaire-results-page .user=${this.resultsUser} .store=${this.store}></questionaire-results-page>` : showingTracker ? html`<questionaire-tracker .user=${this.resultsUser} .store=${this.store}></questionaire-tracker>` : showingMyQuizzes ? this.renderMyQuizzesView() : showingMyStudyCards ? this.renderMyStudyCardsView() : showingMyQuestionnaires ? this.renderMyQuestionnairesView() : showingMySurveys ? this.renderMySurveysView() : html`
            ${!showingShared ? html`
              <questionaire-learning-space-header
                .workspaceReady=${this.workspaceReady}
                .showEmpty=${showEmptyHome}
                .pokemonProgress=${this.pokemonProgress}
              ></questionaire-learning-space-header>
            ` : nothing}
            ${!showingShared && this.status && (!showEmptyHome || this.statusKind === 'error')
              ? html`<p class="questionaire-home-status questionaire-home-status--${this.statusKind}">${this.status}</p>`
              : nothing}
            ${!showEmptyHome && !showingShared && entries.length ? html`
              <div class="questionaire-home-count">${entries.length} questionnaire${entries.length === 1 ? '' : 's'}
                <img src=${infoIcon} alt="" aria-hidden="true">
              </div>
            ` : nothing}
            ${!showingShared && entries.length === 0 && !hasQuizzesToTake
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
              : showingShared
              ? html`
                <questionaire-inbox-page
                  .items=${this.inboxItems}
                  .chatInboxStatus=${this.chatInboxStatus}
                  .loading=${this.loadingInbox}
                  .messageCount=${this.inboxItems.filter(item => !item.read).length}
                  .sharedCount=${(entries as SharedQuestionnaireEntry[]).filter(entry => entry.notification && !entry.stored && !entry.read).length}
                  .sharedDeckCount=${this.sharedStudyDecks.filter(entry => !entry.stored && !entry.read).length}
                ></questionaire-inbox-page>
              `
              : entries.length || hasQuizzesToTake
                ? this.renderEntries(entries)
                : html`<questionaire-home-empty-state variant="library"></questionaire-home-empty-state>`}
            `}
            </div>
          </main>
          ${this.renderFriendsPanel()}
          ${this.inboxOpen ? html`
            <questionaire-inbox-panel
              .items=${this.inboxItems}
              .chatConversations=${this.chatConversations}
              .chatSenderNames=${this.chatSenderNames}
              @questionaire-home-close-inbox=${() => { this.inboxOpen = false }}
              @questionaire-home-open-full-inbox=${() => {
                this.inboxOpen = false
                this.activeNav = 'inbox'
                this.section = 'shared'
                this.dispatchAction('questionaire-home-refresh-inbox')
              }}
            ></questionaire-inbox-panel>
          ` : nothing}
          </div>
      </div>
    `
  }
}
