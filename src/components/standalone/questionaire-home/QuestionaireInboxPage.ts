import { html, nothing } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { InboxItem } from './inboxTypes'

import './QuestionaireInboxDetail'
import './QuestionaireInboxItem'
import 'solid-ui/components/spinner'
import '~icons/lucide/search'
import '~icons/lucide/message-circle-more'
import '~icons/lucide/file-check-corner'
import '~icons/lucide/playing-cards-fan'

@customElement('questionaire-inbox-page')
export default class QuestionaireInboxPage extends WebComponent {
  @property({ attribute: false })
  accessor items: InboxItem[] = []

  @property({ attribute: false })
  accessor chatInboxStatus = ''

  @property({ type: Boolean })
  accessor loading = false

  @property({ type: Number })
  accessor messageCount = 0

  @property({ type: Number })
  accessor sharedCount = 0

  @property({ type: Number })
  accessor sharedDeckCount = 0

  @state()
  private accessor inboxSearch = ''

  @state()
  private accessor selectedInboxItem = ''

  @state()
  private accessor inboxView: 'recent' | 'history' = 'recent'

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchHomeAction (name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }))
  }

  render () {
    const query = this.inboxSearch.trim().toLocaleLowerCase()
    const matchingItems = query
      ? this.items.filter(item => `${item.title} ${item.detail}`.toLocaleLowerCase().includes(query))
      : this.items
    const visibleItems = matchingItems.filter(item =>
      this.inboxView === 'recent' ? !item.read : item.read
    )
    const selected = visibleItems.find(item => item.key === this.selectedInboxItem) ?? visibleItems[0]

    return html`
      <div class="questionaire-home-inbox-page">
        <div class="questionaire-home-inbox-page-heading">
          <div><h1>Inbox</h1><p>Messages and things your friends have shared with you.</p>
            ${this.loading
              ? html`<p class="questionaire-home-inbox-loading" role="status">
                <solid-ui-spinner label="Loading inbox"></solid-ui-spinner>
                <span>Loading inbox…</span>
              </p>`
              : this.chatInboxStatus ? html`<p role="status">${this.chatInboxStatus}</p>` : nothing}
          </div>
          <button class="questionaire-home-inbox-profile" type="button"
            @click=${() => this.dispatchHomeAction('questionaire-home-refresh-inbox')}>Refresh inbox</button>
          <button class="questionaire-home-inbox-profile" type="button"
            @click=${() => this.dispatchHomeAction('questionaire-home-open-profile')}>Create profile</button>
        </div>
        <div class="questionaire-home-inbox-stats">
          <div><span class="questionaire-home-inbox-stat-icon questionaire-home-inbox-stat-icon--purple"><icon-lucide-message-circle-more aria-hidden="true"></icon-lucide-message-circle-more></span><strong>${this.messageCount}</strong><small>Messages</small></div>
          <div><span class="questionaire-home-inbox-stat-icon questionaire-home-inbox-stat-icon--teal"><icon-lucide-file-check-corner aria-hidden="true"></icon-lucide-file-check-corner></span><strong>${this.sharedCount}</strong><small>Shared quizzes</small></div>
          <div><span class="questionaire-home-inbox-stat-icon questionaire-home-inbox-stat-icon--gold"><icon-lucide-playing-cards-fan aria-hidden="true"></icon-lucide-playing-cards-fan></span><strong>${this.sharedDeckCount}</strong><small>Study-card sets</small></div>
        </div>
        <div class="questionaire-home-inbox-browser">
          <div class="questionaire-home-inbox-list-column">
            <label class="questionaire-home-inbox-search"><icon-lucide-search aria-hidden="true"></icon-lucide-search>
              <input type="search" .value=${this.inboxSearch} placeholder="Search inbox" aria-label="Search inbox"
                @input=${(event: Event) => { this.inboxSearch = (event.target as HTMLInputElement).value }}>
            </label>
            <div class="questionaire-home-inbox-tabs" role="tablist" aria-label="Inbox views">
              <button class=${this.inboxView === 'recent' ? 'active' : ''} type="button" role="tab"
                aria-selected=${this.inboxView === 'recent'}
                @click=${() => { this.inboxView = 'recent'; this.selectedInboxItem = '' }}>Recent</button>
              <button class=${this.inboxView === 'history' ? 'active' : ''} type="button" role="tab"
                aria-selected=${this.inboxView === 'history'}
                @click=${() => { this.inboxView = 'history'; this.selectedInboxItem = '' }}>History</button>
            </div>
            <div class="questionaire-home-inbox-items">
              ${visibleItems.length ? visibleItems.map(item => html`
                <questionaire-inbox-item
                  .item=${item}
                  .selected=${selected?.key === item.key}
                  @questionaire-inbox-select=${(event: CustomEvent<{ key: string }>) => {
                    this.selectedInboxItem = event.detail.key
                  }}
                ></questionaire-inbox-item>
              `) : html`<p class="questionaire-home-inbox-page-empty">
                ${this.inboxView === 'recent' ? 'No unacknowledged inbox items.' : 'No acknowledged inbox history.'}
              </p>`}
            </div>
          </div>
          <questionaire-inbox-detail
            .item=${selected}
            @questionaire-inbox-acknowledge=${(event: CustomEvent<{ notificationUri: string }>) =>
              this.dispatchHomeAction('questionaire-home-mark-notification-read', event.detail.notificationUri)}
            @questionaire-inbox-dismiss=${(event: CustomEvent<{ notificationUri: string }>) =>
              this.dispatchHomeAction('questionaire-home-dismiss-notification', event.detail.notificationUri)}
          ></questionaire-inbox-detail>
        </div>
      </div>
    `
  }
}
