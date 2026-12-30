import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { InboxItem } from './inboxTypes'
import type { FriendConversation } from '../../../service/friendChatClient'

import 'solid-ui/components/button'
import '~icons/lucide/inbox'
import '~icons/lucide/message-circle-more'
import '~icons/lucide/file-check-corner'
import '~icons/lucide/playing-cards-fan'
import '~icons/lucide/user-round-check'
import '~icons/lucide/mail-open'
import '~icons/lucide/list-plus'
import '~icons/lucide/clipboard-plus'

@customElement('questionaire-inbox-panel')
export default class QuestionaireInboxPanel extends WebComponent {
  @property({ attribute: false })
  accessor items: InboxItem[] = []

  @property({ attribute: false })
  accessor chatConversations: FriendConversation[] = []

  @property({ attribute: false })
  accessor chatSenderNames: Record<string, string> = {}

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchAction (name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }))
  }

  private renderIcon (kind: InboxItem['kind']) {
    return kind === 'message'
      ? html`<icon-lucide-message-circle-more aria-hidden="true"></icon-lucide-message-circle-more>`
      : kind === 'study-deck'
        ? html`<icon-lucide-playing-cards-fan aria-hidden="true"></icon-lucide-playing-cards-fan>`
        : kind === 'access-request'
          ? html`<icon-lucide-user-round-check aria-hidden="true"></icon-lucide-user-round-check>`
          : html`<icon-lucide-file-check-corner aria-hidden="true"></icon-lucide-file-check-corner>`
  }

  private renderActionIcon (kind: InboxItem['actionIcon'], label: string) {
    return html`
      <span slot="icon" class="questionaire-home-inbox-action-content">
        ${kind === 'mail-open'
          ? html`<icon-lucide-mail-open aria-hidden="true"></icon-lucide-mail-open>`
          : kind === 'clipboard-plus'
            ? html`<icon-lucide-clipboard-plus aria-hidden="true"></icon-lucide-clipboard-plus>`
            : html`<icon-lucide-list-plus aria-hidden="true"></icon-lucide-list-plus>`}
        <small>${label}</small>
      </span>
    `
  }

  private displayItem (item: InboxItem): { title: string; detail: string; eyebrow: string } {
    if (item.kind !== 'message') {
      return { title: item.title, detail: item.detail, eyebrow: item.description }
    }
    const conversation = this.chatConversations.find(candidate =>
      candidate.participantWebIds.includes(item.detail)
    )
    const senderIndex = conversation?.participantWebIds.indexOf(item.detail) ?? -1
    const senderName = this.chatSenderNames[item.detail] ||
      (senderIndex >= 0 ? conversation?.participantNames[senderIndex] : undefined) ||
      item.detail
    const isInvitation = item.title.toLocaleLowerCase().includes('invited')
    return {
      title: isInvitation ? `${senderName} invited you to chat` : `${senderName} sent you a message`,
      detail: conversation?.messages[0]?.content || item.title,
      eyebrow: isInvitation ? 'New chat invitation' : 'New chat message'
    }
  }

  render () {
    const items = this.items.filter(item => !item.read).slice(0, 3)
    return html`
      <div class="questionaire-home-inbox-backdrop" @click=${(event: Event) => {
        if (event.target === event.currentTarget) this.dispatchAction('questionaire-home-close-inbox')
      }}>
        <section class="questionaire-home-inbox-panel" role="dialog" aria-modal="true" aria-labelledby="inbox-panel-title">
          <header class="questionaire-home-inbox-heading">
            <div class="questionaire-home-inbox-title">
              <span><icon-lucide-inbox aria-hidden="true"></icon-lucide-inbox></span>
              <div><small>Your space</small><h2 id="inbox-panel-title">Inbox</h2></div>
            </div>
            <button type="button" aria-label="Close inbox"
              @click=${() => this.dispatchAction('questionaire-home-close-inbox')}>
              ×
            </button>
          </header>
          <div class="questionaire-home-inbox-list">
            ${items.length ? items.map(item => html`
              ${(() => {
                const display = this.displayItem(item)
                return html`
              <div class="questionaire-home-inbox-row">
                <i class="questionaire-home-inbox-dot" aria-hidden="true"></i>
                <span class="questionaire-home-inbox-row-icon questionaire-home-inbox-row-icon--${item.kind}">
                  ${this.renderIcon(item.kind)}
                </span>
                <span class="questionaire-home-inbox-row-copy">
                  <em class="questionaire-home-inbox-row-eyebrow">${display.eyebrow}</em>
                  <strong>${display.title}</strong>
                  <small>${display.detail}</small>
                  <em>Recently</em>
                </span>
                <solid-ui-button class="questionaire-home-inbox-row-action" variant="ghost"
                  aria-label=${item.actionLabel} title=${item.actionLabel}
                  ?disabled=${Boolean(item.unavailableReason)}
                  @click=${() => {
                    if (item.kind !== 'study-task') {
                      this.dispatchAction('questionaire-home-close-inbox')
                    }
                    if (!item.read) this.dispatchAction('questionaire-home-mark-notification-read', item.notificationUri)
                    item.listAction()
                  }}>
                  ${this.renderActionIcon(
                    item.actionIcon,
                    item.actionLabel.includes('Open') ? 'Open' : item.actionLabel.includes('Copy') ? 'Copy' : 'Add'
                  )}
                </solid-ui-button>
              </div>
                `
              })()}
            `) : html`<p class="questionaire-home-inbox-empty">No new messages or shares.</p>`}
          </div>
          <button class="questionaire-home-inbox-full" type="button" @click=${() => {
            this.dispatchAction('questionaire-home-close-inbox')
            this.dispatchAction('questionaire-home-open-full-inbox')
          }}>Open full inbox <span aria-hidden="true">›</span></button>
        </section>
      </div>
    `
  }
}
