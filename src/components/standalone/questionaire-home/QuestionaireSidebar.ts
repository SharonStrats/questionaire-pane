import { html, nothing, type TemplateResult } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import brandIcon from '../../../assets/questionnaire-home/brand.svg'
import type { QuestionaireSidebarItemSelection } from './QuestionaireSidebarItem'

import 'solid-ui/components/menu'
import './QuestionaireSidebarItem'
import '~icons/lucide/house'
import '~icons/lucide/menu'
import '~icons/lucide/users'
import '~icons/lucide/inbox'
import '~icons/lucide/folder'
import '~icons/lucide/square-pen'
import '~icons/lucide/file-text'
import '~icons/lucide/list-checks'
import '~icons/lucide/flame'
import '~icons/lucide/pen-line'
import '~icons/lucide/layers-3'
import '~icons/lucide/calculator'

export type QuestionaireSidebarNav = 'home' | 'friends' | 'contacts' | 'writing-assignments' | 'writing-practice' | 'sentence-workshop' | 'study-modules' | 'math' | 'documents' | 'inbox' | 'quizzes' | 'study-cards' | 'questionnaires' | 'surveys' | 'results' | 'tracker'
export type QuestionaireSidebarArea = 'learning' | 'content'
export type QuestionaireSidebarSelection = QuestionaireSidebarItemSelection

@customElement('questionaire-sidebar')
export default class QuestionaireSidebar extends WebComponent {
  @property({ attribute: false })
  accessor activeNav: QuestionaireSidebarNav = 'home'

  @property({ type: String })
  accessor area: QuestionaireSidebarArea = 'learning'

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

  private renderItem (nav: QuestionaireSidebarNav | 'english', label: string, icon: TemplateResult, options: {
    activity?: 'paragraph' | 'essay'
    subitem?: boolean
    count?: number
    badge?: number
  } = {}) {
    return html`
      <questionaire-sidebar-item
        .nav=${nav}
        .label=${label}
        .icon=${icon}
        .activity=${options.activity}
        .active=${this.activeNav === nav}
        .subitem=${options.subitem ?? false}
        .count=${options.count ?? 0}
        .badge=${options.badge ?? 0}
      ></questionaire-sidebar-item>
    `
  }

  private renderMobileItem (nav: QuestionaireSidebarNav | 'english', label: string, icon: TemplateResult, options: {
    activity?: 'paragraph' | 'essay'
  } = {}) {
    return html`
      <questionaire-sidebar-item
        .nav=${nav}
        .label=${label}
        .icon=${icon}
        .activity=${options.activity}
        .active=${this.activeNav === nav}
        mobile
      ></questionaire-sidebar-item>
    `
  }

  private renderNavigation (mobile = false) {
    const render = (nav: QuestionaireSidebarNav | 'english', label: string, icon: TemplateResult, options: {
      activity?: 'paragraph' | 'essay'
      subitem?: boolean
      count?: number
      badge?: number
    } = {}) => mobile
      ? this.renderMobileItem(nav, label, icon, options)
      : this.renderItem(nav, label, icon, options)

    if (this.area === 'content') {
        return html`
        ${render('home', 'Home', html`<icon-lucide-house aria-hidden="true"></icon-lucide-house>`)}
        ${render('questionnaires', 'Questionnaires', html`<icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text>`)}
        ${render('study-modules', 'Study Modules', html`<icon-lucide-layers-3 aria-hidden="true"></icon-lucide-layers-3>`)}
        ${render('contacts', 'Contacts', html`<icon-lucide-users aria-hidden="true"></icon-lucide-users>`)}
        ${render('writing-assignments', 'Writing assignments', html`<icon-lucide-pen-line aria-hidden="true"></icon-lucide-pen-line>`)}
      `
    }

    // The mobile menu needs each selectable item to be a direct child.
    const math = render('math', 'Math', html`<icon-lucide-calculator aria-hidden="true"></icon-lucide-calculator>`)
    return html`
      ${render('home', 'Home', html`<icon-lucide-house aria-hidden="true"></icon-lucide-house>`)}
      ${render('friends', 'Friends', html`<icon-lucide-users aria-hidden="true"></icon-lucide-users>`, { count: this.friendCount })}
      ${render('inbox', 'Inbox', html`<icon-lucide-inbox aria-hidden="true"></icon-lucide-inbox>`, { badge: this.unreadCount })}
      ${render('quizzes', 'My quizzes', html`<icon-lucide-folder aria-hidden="true"></icon-lucide-folder>`)}
      ${render('study-cards', 'My study cards', html`<icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text>`)}
      ${render('results', 'Review results', html`<icon-lucide-list-checks aria-hidden="true"></icon-lucide-list-checks>`)}
      ${render('tracker', 'Study Planner', html`<icon-lucide-list-checks aria-hidden="true"></icon-lucide-list-checks>`)}
      ${render('documents', 'My Documents', html`<icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text>`)}
      <div class="questionaire-home-sidebar-group">
        <span class="questionaire-home-sidebar-group-title">English</span>
        ${render('writing-practice', 'Paragraph Practice', html`<icon-lucide-square-pen aria-hidden="true"></icon-lucide-square-pen>`, { activity: 'paragraph', subitem: true })}
        ${render('writing-practice', 'Essay Practice', html`<icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text>`, { activity: 'essay', subitem: true })}
        ${render('sentence-workshop', 'Sentence Workshop', html`<icon-lucide-pen-line aria-hidden="true"></icon-lucide-pen-line>`, { subitem: true })}
      </div>
      ${render('study-modules', 'My Study Modules', html`<icon-lucide-layers-3 aria-hidden="true"></icon-lucide-layers-3>`)}
      ${mobile ? math : html`<div class="questionaire-home-sidebar-group" role="group" aria-label="Math">
        <span class="questionaire-home-sidebar-group-title">Math</span>
        ${math}
      </div>`}
    `
  }

  render () {
    const areaLabel = this.area === 'content' ? 'Content Studio' : 'My Learning'
    return html`
      <aside class="questionaire-home-sidebar">
        <div class="questionaire-home-sidebar-brand">
          <div class="questionaire-home-brand-icon"><img src=${brandIcon} alt="" aria-hidden="true"></div>
          <solid-ui-menu class="questionaire-home-mobile-menu" placement="bottom-start" distance="6">
            <button type="button" slot="trigger" class="questionaire-home-mobile-menu-trigger"
              aria-label="Open ${areaLabel} navigation">
              <icon-lucide-menu aria-hidden="true"></icon-lucide-menu>
            </button>
            ${this.renderNavigation(true)}
          </solid-ui-menu>
          <span>Solid Learn</span>
        </div>
        <nav class="questionaire-home-sidebar-nav" aria-label="${areaLabel} navigation">
          ${this.renderNavigation()}
        </nav>
        ${this.area === 'learning' ? html`
          <div class="questionaire-home-streak">
            <span aria-hidden="true"><icon-lucide-flame></icon-lucide-flame></span>
            <div>
              <strong>${this.currentStreak ? `${this.currentStreak} day streak` : 'Start your streak'}</strong>
              <small>${this.currentStreak ? 'Keep it going today' : 'Study today to begin'}</small>
            </div>
          </div>
        ` : nothing}
      </aside>
    `
  }
}
