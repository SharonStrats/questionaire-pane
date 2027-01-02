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
import QuestionaireContacts from './QuestionaireContacts'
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
import './QuestionaireWritingPractice'
import './QuestionaireContentStudioHome'
import './study-module/QuestionaireStudyModules'
import QuestionaireStudyModules from './study-module/QuestionaireStudyModules'
import './QuestionaireDocuments'
import './QuestionaireCatalogManager'
import '../math/MathPractice'
import '../study-planner/StudyPlanner'
import StudyPlannerAddDialog from '../study-planner/StudyPlannerAddDialog'
import type { InboxItem } from './inboxTypes'
import { buildInboxItems } from './buildInboxItems'
import type { StudyTaskAssignment } from '../../../service/studyTaskNotifications'
import { getInboxCounts } from './inboxCounts'
import type { FriendSummary } from './QuestionaireFriendsPanel'
import type { QuestionaireSidebarArea, QuestionaireSidebarNav, QuestionaireSidebarSelection } from './QuestionaireSidebar'
import type { StudyDeckSummary } from './QuestionaireStudyCardsSection'
import type { HomeSection } from './homeNavigation'
import type { PokemonProgress } from '../../../service/pokemonProgress'
import type { ChatInboxNotification } from '../../../service/chatNotifications'
import type { FriendConversation } from '../../../service/friendChatClient'
import type { EnglishPracticeAttempt, WritingPracticeEntry } from '../../../service/englishPracticePersistence'
import type { StudyModuleEntry } from '../../../service/studyModulePersistence'
import type { StudyModuleProgress } from '../../../service/studyModuleProgress'
import type { WorkspaceDocument } from '../../../service/workspaceDocuments'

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
  accessor friendStatus = ''

  @property({ type: Boolean })
  accessor friendBusy = false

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
  accessor writingPracticeEntries: WritingPracticeEntry[] = []

  @property({ attribute: false })
  accessor writingPracticeAttempts: EnglishPracticeAttempt[] = []

  @property({ type: Boolean })
  accessor loadingWritingPractice = false

  @property({ attribute: false })
  accessor studyModules: StudyModuleEntry[] = []
  accessor studyModuleProgress: Record<string, StudyModuleProgress> = {}

  @property({ type: Boolean })
  accessor loadingStudyModules = false

  @property({ attribute: false })
  accessor documents: WorkspaceDocument[] = []

  @property({ type: Boolean })
  accessor loadingDocuments = false
  @property({ attribute: false })
  accessor sharedStudyDecks: SharedStudyDeckEntry[] = []

  @state()
  private accessor friendsOpen = false
  private contactsDialog: QuestionaireContacts | undefined

  @state()
  private accessor activeNav: QuestionaireSidebarNav = 'home'

  @state()
  private accessor area: QuestionaireSidebarArea = 'learning'

  @state()
  private accessor catalogOpen = false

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
      sharedDocuments: this.documents,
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
    this.catalogOpen = false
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
      if (this.contactsDialog) return
      this.contactsDialog = showDialog(QuestionaireContacts, {
        props: {
          store: this.store ?? undefined,
          user: this.resultsUser ?? undefined,
          workspaceUrl: this.workspaceUrl
        },
        onClose: () => { this.contactsDialog = undefined; this.activeNav = 'home'; this.requestUpdate() }
      })
    } else if (nav === 'writing-assignments') {
      this.activeNav = 'writing-assignments'
    } else if (nav === 'writing-practice') {
      if (activity) {
        this.dispatchAction('questionaire-home-open-english', activity)
      } else {
        this.activeNav = 'writing-practice'
        this.section = 'mine'
      }
    } else if (nav === 'sentence-workshop') {
      this.activeNav = 'sentence-workshop'
      this.dispatchAction('questionaire-home-open-sentence-workshop')
    } else if (nav === 'study-modules') {
      this.activeNav = 'study-modules'
      this.section = 'mine'
    } else if (nav === 'math' && this.area === 'learning') {
      this.activeNav = 'math'
      this.section = 'mine'
      this.dispatchAction('questionaire-home-scroll-top')
    } else if (nav === 'documents') {
      this.activeNav = 'documents'
      this.section = 'mine'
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

  private openStudyModuleCreator (): void {
    this.activeNav = 'study-modules'
    this.section = 'mine'
    void this.updateComplete.then(() => {
      this.querySelector<QuestionaireStudyModules>('questionaire-study-modules')?.openCreate()
    })
  }

  selectArea (area: QuestionaireSidebarArea): void {
    this.area = area
    this.activeNav = 'home'
    this.section = 'mine'
    this.catalogOpen = false
    this.friendsOpen = false
    this.inboxOpen = false
  }

  showStudyModules (): void {
    this.activeNav = 'study-modules'
    this.section = 'mine'
  }

  showCatalog (): void {
    this.activeNav = 'home'
    this.section = 'mine'
    this.catalogOpen = true
  }

  private openTrackerDialog (entry: QuestionnaireEntry): void {
    this.openTrackerActivityDialog({
      title: entry.title,
      resource: entry.subject,
      label: entry.kind
    })
  }

  private openTrackerActivityDialog (activity: {
    title: string
    resource: NamedNode
    resources?: NamedNode[]
    label: string
  }): void {
    if (!this.store || !this.resultsUser) return
    showDialog<StudyPlannerAddDialog>(StudyPlannerAddDialog, {
      props: {
        activityTitle: activity.title,
        activityResource: activity.resource,
        activityResources: activity.resources,
        activityLabel: activity.label,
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
        .status=${this.friendStatus}
        .busy=${this.friendBusy}
        @questionaire-home-close-friends=${() => { this.friendsOpen = false }}
      ></questionaire-friends-panel>
    `
  }

  render () {
    const showingShared = this.section === 'shared'
    const showingMyQuizzes = !showingShared && this.activeNav === 'quizzes'
    const showingMyStudyCards = !showingShared && this.activeNav === 'study-cards'
    const showingMyQuestionnaires = !showingShared && this.activeNav === 'questionnaires'
    const showingMyDocuments = !showingShared && this.activeNav === 'documents'
    const showingCatalog = !showingShared && this.catalogOpen
    const showingMySurveys = !showingShared && this.activeNav === 'surveys'
    const showingWritingAssignments = !showingShared && this.activeNav === 'writing-assignments'
    const showingWritingPractice = !showingShared && this.activeNav === 'writing-practice'
    const showingStudyModules = !showingShared && this.activeNav === 'study-modules'
    const showingMath = !showingShared && this.activeNav === 'math'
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
            ${this.area === 'learning' && !showingShared && !showingMyQuizzes && !showingMath ? html`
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
              .studyModules=${this.studyModules}
              .loadingStudyModules=${this.loadingStudyModules}
              .writingPracticeEntries=${this.writingPracticeEntries}
              .documents=${this.documents}
              .store=${this.store}
              .user=${this.resultsUser}
              .workspaceUrl=${this.workspaceUrl}
              .studyModuleProgress=${this.studyModuleProgress}
              @questionaire-home-open-study-module-creator=${this.openStudyModuleCreator}
            ></questionaire-content-studio-home>                                                                                    ` : showingCatalog ? html`<questionaire-catalog-manager .store=${this.store} .user=${this.resultsUser} .workspaceUrl=${this.workspaceUrl}></questionaire-catalog-manager>` : showingMyDocuments ? html`<questionaire-documents .documents=${this.documents} .loading=${this.loadingDocuments} @questionaire-home-open-catalog=${() => { this.catalogOpen = true; this.activeNav = 'home' }}></questionaire-documents>                        ` : showingResults ? html`<questionaire-results-page .user=${this.resultsUser} .store=${this.store} .writingAttempts=${this.writingPracticeAttempts} .loadingWritingPractice=${this.loadingWritingPractice}></questionaire-results-page>` : showingTracker ? html`<study-planner .user=${this.resultsUser} .store=${this.store}></study-planner>` : showingStudyModules ? html`
              <questionaire-study-modules
                .modules=${this.studyModules}
                .loading=${this.loadingStudyModules}
                .entries=${this.filteredEntries}
                .writingEntries=${this.writingPracticeEntries}
                .documents=${this.documents}
                .store=${this.store}
                .user=${this.resultsUser}
                .workspaceUrl=${this.workspaceUrl}
                .progress=${this.studyModuleProgress}
                .creator=${this.area === 'content'}
              ></questionaire-study-modules>
            ` : showingMath ? html`
              <questionaire-math .store=${this.store} .workspaceUrl=${this.workspaceUrl} .user=${this.resultsUser}></questionaire-math>
            ` : showingMyQuizzes ? html`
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
            ` : showingWritingPractice ? html`
              <questionaire-writing-practice
                .workspaceUrl=${this.workspaceUrl}
                .entries=${this.writingPracticeEntries}
                .attempts=${this.writingPracticeAttempts}
                .loading=${this.loadingWritingPractice}
              ></questionaire-writing-practice>
            ` : showingWritingAssignments ? html`
              <questionaire-english-assignments
                .store=${this.store}
                .user=${this.resultsUser}
                .workspaceUrl=${this.workspaceUrl}
                .entries=${this.writingPracticeEntries}
                .loading=${this.loadingWritingPractice}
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
