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
import './QuestionaireContacts'
import './QuestionaireEnglishAssignments'
import './QuestionaireSidebar'
import './QuestionaireHomeAccessActions'
import './QuestionaireHomeHeader'
import './QuestionaireInboxPanel'
import './QuestionaireResultsPage'
import './home-overview'
import './my-quizzes'
import './my-study-cards'
import './my-questionnaires'
import './my-surveys'
import './QuestionaireContentStudioHome'
import '../study-planner/StudyPlanner'
import StudyPlannerAddDialog from '../study-planner/StudyPlannerAddDialog'
import type { InboxItem } from './inboxTypes'
import { buildInboxItems } from './buildInboxItems'
import type { StudyTaskAssignment } from '../../../service/studyTaskNotifications'
import { getInboxCounts } from './inboxCounts'
import type { FriendSearchResult, FriendSummary } from './QuestionaireFriendsPanel'
import type { QuestionaireSidebarArea, QuestionaireSidebarSelection } from './QuestionaireSidebar'
import type { StudyDeckSummary } from './QuestionaireStudyCardsSection'
import type { HomeSection } from './homeNavigation'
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

  @property({ type: String })
  accessor workspaceUrl = ''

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
  accessor studyTaskNotifications: StudyTaskAssignment[] = []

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
  private accessor activeNav: 'home' | 'friends' | 'contacts' | 'english-paragraph-assignments' | 'english-essay-assignments' | 'inbox' | 'quizzes' | 'study-cards' | 'questionnaires' | 'surveys' | 'results' | 'tracker' = 'home'

  @state()
  private accessor area: QuestionaireSidebarArea = 'learning'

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
      studyTaskNotifications: this.studyTaskNotifications,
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
      , studyTaskNotifications: this.studyTaskNotifications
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
    } else if (nav === 'contacts') {
      this.activeNav = 'contacts'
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

  private handleAreaSelection (event: CustomEvent<QuestionaireSidebarArea>): void {
    this.selectArea(event.detail)
  }

  selectArea (area: QuestionaireSidebarArea): void {
    this.area = area
    this.activeNav = 'home'
    this.section = 'mine'
    this.friendsOpen = false
    this.inboxOpen = false
  }

  private openTrackerDialog (entry: QuestionnaireEntry): void {
    if (!this.store || !this.resultsUser) return
    showDialog<StudyPlannerAddDialog>(StudyPlannerAddDialog, {
      props: {
        entry,
        store: this.store,
        user: this.resultsUser,
        onSaved: () => this.dispatchAction('questionaire-home-tracker-updated')
      }
    })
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
    const showingContacts = !showingShared && this.activeNav === 'contacts'
    const showingParagraphAssignments = !showingShared && this.activeNav === 'english-paragraph-assignments'
    const showingEssayAssignments = !showingShared && this.activeNav === 'english-essay-assignments'
    const showingResults = !showingShared && this.activeNav === 'results'
    const showingTracker = !showingShared && this.activeNav === 'tracker'
    const showingContentHome = this.area === 'content' && !showingShared && this.activeNav === 'home'
    const entries = showingShared ? this.sharedEntries : this.filteredEntries
    const hasQuizzesToTake = !showingShared && this.quizzesToTake.length > 0
    const showEmptyHome = !showingShared && !showingMyQuizzes && entries.length === 0 && !hasQuizzesToTake
    const inboxCount = this.inboxCounts.unreadTotal
    return html`
      <div class="questionaire-home-shell questionaire-home-shell--redesigned">
        <questionaire-sidebar
          .activeNav=${this.activeNav}
          .area=${this.area}
          .showingShared=${showingShared}
          .friendCount=${this.friendCount}
          .unreadCount=${inboxCount}
          .currentStreak=${this.pokemonProgress?.currentStreak ?? 0}
          @questionaire-sidebar-select=${this.handleSidebarSelection}
          @questionaire-sidebar-area-select=${this.handleAreaSelection}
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
            ${this.area === 'learning' && !showingShared && !showingMyQuizzes ? html`
              <questionaire-home-access-actions
                .sharedCount=${this.sharedItemsToAddCount}
                .addingShared=${this.addingShared}
              ></questionaire-home-access-actions>
            ` : nothing}
            ${showingContentHome ? html`<questionaire-content-studio-home
              .entries=${this.filteredEntries}
              .quizAverages=${this.quizAverages}
              .loadingCreatedQuizzes=${this.loadingCreatedQuizzes}
              .status=${this.status}
              .statusKind=${this.statusKind}
              .workspaceReady=${this.workspaceReady}
              .workspaceCreated=${this.workspaceCreated}
              .pokemonProgress=${this.pokemonProgress}
            ></questionaire-content-studio-home>` : showingResults ? html`<questionaire-results-page .user=${this.resultsUser} .store=${this.store}></questionaire-results-page>` : showingTracker ? html`<study-planner .user=${this.resultsUser} .store=${this.store}></study-planner>` : showingMyQuizzes ? html`
              <questionaire-my-quizzes
                .entries=${this.quizzesToTake}
                .publishedEntries=${this.publishedEntries}
                .publishedAccessReady=${this.publishedAccessReady}
                .loadingCreatedQuizzes=${this.loadingCreatedQuizzes}
                .quizAverages=${this.quizAverages}
                .liveGameEndpoint=${this.liveGameEndpoint}
                .status=${this.status}
                .statusKind=${this.statusKind}
                @questionaire-home-add-to-tracker=${(event: CustomEvent<QuestionnaireEntry>) => this.openTrackerDialog(event.detail)}
              ></questionaire-my-quizzes>
            ` : showingMyStudyCards ? html`
              <questionaire-my-study-cards
                .decks=${this.studyDecks}
                .status=${this.status}
                .statusKind=${this.statusKind}
              ></questionaire-my-study-cards>
            ` : showingMyQuestionnaires ? html`
              <questionaire-my-questionnaires
                .entries=${this.filteredEntries}
                .quizAverages=${this.quizAverages}
                .loadingCreatedQuizzes=${this.loadingCreatedQuizzes}
                .status=${this.status}
                .statusKind=${this.statusKind}
              ></questionaire-my-questionnaires>
            ` : showingMySurveys ? html`
              <questionaire-my-surveys
                .entries=${this.surveysToTake}
                .publishedEntries=${this.publishedEntries.filter(entry => entry.kind === 'survey')}
                .quizAverages=${this.quizAverages}
                .liveGameEndpoint=${this.liveGameEndpoint}
                .status=${this.status}
                .statusKind=${this.statusKind}
              ></questionaire-my-surveys>
            ` : showingContacts ? html`
              <questionaire-contacts
                .store=${this.store}
                .user=${this.resultsUser}
              ></questionaire-contacts>
            ` : showingParagraphAssignments || showingEssayAssignments ? html`
              <questionaire-english-assignments
                .practiceType=${showingParagraphAssignments ? 'paragraph' : 'essay'}
                .store=${this.store}
                .user=${this.resultsUser}
                .workspaceUrl=${this.workspaceUrl}
              ></questionaire-english-assignments>
            ` : showingShared ? html`
              <questionaire-inbox-page
                .items=${this.inboxItems}
                .chatInboxStatus=${this.chatInboxStatus}
                .loading=${this.loadingInbox}
                .messageCount=${this.inboxItems.filter(item => !item.read).length}
                .sharedCount=${(entries as SharedQuestionnaireEntry[]).filter(entry => entry.notification && !entry.stored && !entry.read).length}
                .sharedDeckCount=${this.sharedStudyDecks.filter(entry => !entry.stored && !entry.read).length}
              ></questionaire-inbox-page>
            ` : html`
              <questionaire-home-overview
                .entries=${entries}
                .quizzesToTake=${this.quizzesToTake}
                .surveysToTake=${this.surveysToTake}
                .publishedEntries=${this.publishedEntries}
                .quizAverages=${this.quizAverages}
                .studyDecks=${this.studyDecks}
                .friends=${this.friends}
                .pokemonProgress=${this.pokemonProgress}
                .liveGameEndpoint=${this.liveGameEndpoint}
                .status=${this.status}
                .statusKind=${this.statusKind}
                .workspaceReady=${this.workspaceReady}
                .workspaceCreated=${this.workspaceCreated}
                .loadingCreatedQuizzes=${this.loadingCreatedQuizzes}
                .showEmpty=${showEmptyHome}
              ></questionaire-home-overview>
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
