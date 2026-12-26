import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import brandIcon from '../../../assets/questionnaire-home/brand.svg'

import 'solid-ui/components/menu'
import 'solid-ui/components/menu-item'
import '~icons/lucide/house'
import '~icons/lucide/menu'
import '~icons/lucide/users'
import '~icons/lucide/inbox'
import '~icons/lucide/folder'
import '~icons/lucide/square-pen'
import '~icons/lucide/file-text'
import '~icons/lucide/list-checks'
import '~icons/lucide/flame'

export type QuestionaireSidebarNav = 'home' | 'friends' | 'inbox' | 'quizzes' | 'study-cards' | 'questionnaires' | 'surveys' | 'results' | 'tracker'
export type QuestionaireSidebarSelection = {
  nav: QuestionaireSidebarNav | 'english'
  activity?: 'paragraph' | 'essay'
}

@customElement('questionaire-sidebar')
export default class QuestionaireSidebar extends WebComponent {
  @property({ attribute: false })
  accessor activeNav: QuestionaireSidebarNav = 'home'

  @property({ type: Boolean })
  accessor showingShared = false

  @property({ type: Number })
  accessor friendCount = 0

  @property({ type: Number })
  accessor unreadCount = 0

  @property({ type: Number })
  accessor currentStreak = 0

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private select (selection: QuestionaireSidebarSelection): void {
    this.dispatchEvent(new CustomEvent<QuestionaireSidebarSelection>('questionaire-sidebar-select', {
      bubbles: true,
      composed: true,
      detail: selection
    }))
  }

  render () {
    const selectHome = () => this.select({ nav: 'home' })
    const selectFriends = () => this.select({ nav: 'friends' })
    const selectInbox = () => this.select({ nav: 'inbox' })
    const selectQuizzes = () => this.select({ nav: 'quizzes' })
    const selectStudyCards = () => this.select({ nav: 'study-cards' })
    const selectQuestionnaires = () => this.select({ nav: 'questionnaires' })
    const selectSurveys = () => this.select({ nav: 'surveys' })
    const selectResults = () => this.select({ nav: 'results' })
    const selectTracker = () => this.select({ nav: 'tracker' })
    const selectEnglish = (activity: 'paragraph' | 'essay') => this.select({ nav: 'english', activity })

    return html`
      <aside class="questionaire-home-sidebar">
        <div class="questionaire-home-sidebar-brand">
          <div class="questionaire-home-brand-icon"><img src=${brandIcon} alt="" aria-hidden="true"></div>
          <solid-ui-menu class="questionaire-home-mobile-menu" placement="bottom-start" distance="6">
            <button type="button" slot="trigger" class="questionaire-home-mobile-menu-trigger"
              aria-label="Open questionnaire navigation">
              <icon-lucide-menu aria-hidden="true"></icon-lucide-menu>
            </button>
            <solid-ui-menu-item ?selected=${this.activeNav === 'home'} @solid-ui-select=${selectHome}>
              <icon-lucide-house slot="left-icon" aria-hidden="true"></icon-lucide-house>Home
            </solid-ui-menu-item>
            <solid-ui-menu-item ?selected=${this.activeNav === 'quizzes'} @solid-ui-select=${selectQuizzes}>
              <icon-lucide-folder slot="left-icon" aria-hidden="true"></icon-lucide-folder>My quizzes
            </solid-ui-menu-item>
            <solid-ui-menu-item ?selected=${this.activeNav === 'study-cards'} @solid-ui-select=${selectStudyCards}>
              <icon-lucide-file-text slot="left-icon" aria-hidden="true"></icon-lucide-file-text>My study cards
            </solid-ui-menu-item>
            <solid-ui-menu-item ?selected=${this.activeNav === 'surveys'} @solid-ui-select=${selectSurveys}>
              <icon-lucide-file-text slot="left-icon" aria-hidden="true"></icon-lucide-file-text>My surveys
            </solid-ui-menu-item>
            <solid-ui-menu-item ?selected=${this.activeNav === 'results'} @solid-ui-select=${selectResults}>
              <icon-lucide-list-checks slot="left-icon" aria-hidden="true"></icon-lucide-list-checks>Review results
            </solid-ui-menu-item>
            <solid-ui-menu-item ?selected=${this.activeNav === 'tracker'} @solid-ui-select=${selectTracker}>
              <icon-lucide-list-checks slot="left-icon" aria-hidden="true"></icon-lucide-list-checks>Study Planner
            </solid-ui-menu-item>
            <solid-ui-menu-item ?selected=${this.activeNav === 'questionnaires'} @solid-ui-select=${selectQuestionnaires}>
              <icon-lucide-file-text slot="left-icon" aria-hidden="true"></icon-lucide-file-text>My questionnaires
            </solid-ui-menu-item>
            <solid-ui-menu-item @solid-ui-select=${() => selectEnglish('paragraph')}>
              <icon-lucide-square-pen slot="left-icon" aria-hidden="true"></icon-lucide-square-pen>Paragraph Practice
            </solid-ui-menu-item>
            <solid-ui-menu-item @solid-ui-select=${() => selectEnglish('essay')}>
              <icon-lucide-file-text slot="left-icon" aria-hidden="true"></icon-lucide-file-text>Essay Practice
            </solid-ui-menu-item>
          </solid-ui-menu>
          <span>Solid Learn</span>
        </div>
        <nav class="questionaire-home-sidebar-nav" aria-label="Questionnaire navigation">
          <button class="questionaire-home-sidebar-item ${this.activeNav === 'home' ? 'questionaire-home-sidebar-item--active' : ''}" type="button"
            @click=${selectHome}>
            <icon-lucide-house aria-hidden="true"></icon-lucide-house> Home
          </button>
          <button class="questionaire-home-sidebar-item ${this.activeNav === 'friends' ? 'questionaire-home-sidebar-item--active' : ''}" type="button"
            @click=${selectFriends}>
            <icon-lucide-users aria-hidden="true"></icon-lucide-users> Friends
            ${this.friendCount ? html`<b class="questionaire-home-sidebar-count">${this.friendCount}</b>` : nothing}
          </button>
          <button class="questionaire-home-sidebar-item ${this.showingShared || this.activeNav === 'inbox' ? 'questionaire-home-sidebar-item--active' : ''}"
            type="button" @click=${selectInbox}>
            <icon-lucide-inbox aria-hidden="true"></icon-lucide-inbox> Inbox
            ${this.unreadCount ? html`<b class="questionaire-home-sidebar-badge">${this.unreadCount}</b>` : nothing}
          </button>
          <button class="questionaire-home-sidebar-item ${this.activeNav === 'quizzes' ? 'questionaire-home-sidebar-item--active' : ''}" type="button"
            @click=${selectQuizzes}>
            <icon-lucide-folder aria-hidden="true"></icon-lucide-folder> My quizzes
          </button>
          <button class="questionaire-home-sidebar-item ${this.activeNav === 'study-cards' ? 'questionaire-home-sidebar-item--active' : ''}" type="button"
            @click=${selectStudyCards}>
            <icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text> My study cards
          </button>
          <button class="questionaire-home-sidebar-item ${this.activeNav === 'surveys' ? 'questionaire-home-sidebar-item--active' : ''}" type="button"
            @click=${selectSurveys}>
            <icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text> My surveys
          </button>
          <button class="questionaire-home-sidebar-item ${this.activeNav === 'results' ? 'questionaire-home-sidebar-item--active' : ''}" type="button"
            @click=${selectResults}>
            <icon-lucide-list-checks aria-hidden="true"></icon-lucide-list-checks> Review results
          </button>
          <button class="questionaire-home-sidebar-item ${this.activeNav === 'tracker' ? 'questionaire-home-sidebar-item--active' : ''}" type="button"
            @click=${selectTracker}>
            <icon-lucide-list-checks aria-hidden="true"></icon-lucide-list-checks> Study Planner
          </button>
          <button class="questionaire-home-sidebar-item ${this.activeNav === 'questionnaires' ? 'questionaire-home-sidebar-item--active' : ''}" type="button"
            @click=${selectQuestionnaires}>
            <icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text> My questionnaires
          </button>
          <div class="questionaire-home-sidebar-group">
            <div class="questionaire-home-sidebar-group-title">
              <span>English</span>
            </div>
            <button class="questionaire-home-sidebar-item questionaire-home-sidebar-subitem" type="button"
              @click=${() => selectEnglish('paragraph')}>
              <icon-lucide-square-pen aria-hidden="true"></icon-lucide-square-pen> Paragraph Practice
            </button>
            <button class="questionaire-home-sidebar-item questionaire-home-sidebar-subitem" type="button"
              @click=${() => selectEnglish('essay')}>
              <icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text> Essay Practice
            </button>
          </div>
        </nav>
        <div class="questionaire-home-streak">
          <span aria-hidden="true"><icon-lucide-flame></icon-lucide-flame></span>
          <div>
            <strong>${this.currentStreak ? `${this.currentStreak} day streak` : 'Start your streak'}</strong>
            <small>${this.currentStreak ? 'Keep it going today' : 'Study today to begin'}</small>
          </div>
        </div>
      </aside>
    `
  }
}
