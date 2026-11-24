import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'

import 'solid-ui/components/account'
import 'solid-ui/components/button'
import 'solid-ui/components/provider'
import '~icons/lucide/search'
import '~icons/lucide/users'
import '~icons/lucide/inbox'
import '~icons/lucide/message-circle-more'
import '~icons/lucide/folder-open'

@customElement('questionaire-home-header')
export default class QuestionaireHomeHeader extends WebComponent {
  @property({ attribute: false })
  accessor searchQuery = ''

  @property({ type: Number })
  accessor friendCount = 0

  @property({ type: Number })
  accessor inboxCount = 0

  @property({ type: Number })
  accessor chatUnread = 0

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchAction (name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }))
  }

  private renderCountBadge (count: number, kind: 'friends' | 'inbox') {
    if (count <= 0) return ''
    return html`<span class="questionaire-home-header-badge questionaire-home-header-badge--${kind}" aria-hidden="true">${count > 99 ? '99+' : count}</span>`
  }

  render () {
    return html`
      <header class="questionaire-home-header">
        <div class="questionaire-home-header-inner">
          <label class="questionaire-home-search">
            <icon-lucide-search aria-hidden="true"></icon-lucide-search>
            <input type="search" .value=${this.searchQuery}
              @input=${(event: Event) => this.dispatchAction('questionaire-home-search', (event.target as HTMLInputElement).value)}
              placeholder="Search quizzes">
          </label>
          <div class="questionaire-home-header-actions">
            <solid-ui-button class="questionaire-home-header-icon" variant="ghost"
              aria-label=${this.friendCount
                ? `Open friends, ${this.friendCount} ${this.friendCount === 1 ? 'friend' : 'friends'}`
                : 'Open friends'}
              @click=${() => this.dispatchAction('questionaire-home-open-friends')}>
              <icon-lucide-users slot="icon" aria-hidden="true"></icon-lucide-users>
              ${this.renderCountBadge(this.friendCount, 'friends')}
            </solid-ui-button>
            <solid-ui-button class="questionaire-home-header-icon" variant="ghost"
              aria-label=${this.inboxCount
                ? `Open inbox, ${this.inboxCount} ${this.inboxCount === 1 ? 'item' : 'items'}`
                : 'Open inbox'}
              @click=${() => this.dispatchAction('questionaire-home-refresh-inbox')}>
              <icon-lucide-inbox slot="icon" aria-hidden="true"></icon-lucide-inbox>
              ${this.renderCountBadge(this.inboxCount, 'inbox')}
            </solid-ui-button>
            <solid-ui-button class="questionaire-home-header-icon" variant="ghost"
              aria-label="Chat with friends" title="Chat with friends"
              @click=${() => this.dispatchAction('questionaire-home-open-chat')}>
              <icon-lucide-message-circle-more slot="icon" aria-hidden="true"></icon-lucide-message-circle-more>
              ${this.chatUnread ? html`<span class="questionaire-home-sidebar-badge">${this.chatUnread}</span>` : ''}
            </solid-ui-button>
            <solid-ui-button class="questionaire-home-pod-button" variant="ghost" aria-label="Open my Pod" title="Open my Pod"
              @click=${() => this.dispatchAction('questionaire-home-open-pod')}>
              <icon-lucide-folder-open slot="icon" aria-hidden="true"></icon-lucide-folder-open>
            </solid-ui-button>
            <solid-ui-provider><solid-ui-account></solid-ui-account></solid-ui-provider>
          </div>
        </div>
      </header>
    `
  }
}
