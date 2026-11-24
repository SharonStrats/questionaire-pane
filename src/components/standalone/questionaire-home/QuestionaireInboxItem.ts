import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { InboxItem } from './inboxTypes'

import 'solid-ui/components/button'
import '~icons/lucide/message-circle-more'
import '~icons/lucide/file-check-corner'
import '~icons/lucide/playing-cards-fan'
import '~icons/lucide/user-round-check'
import '~icons/lucide/mail-open'
import '~icons/lucide/list-plus'
import '~icons/lucide/clipboard-plus'

@customElement('questionaire-inbox-item')
export default class QuestionaireInboxItem extends WebComponent {
  @property({ attribute: false })
  accessor item: InboxItem | undefined

  @property({ type: Boolean })
  accessor selected = false

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchSelect (): void {
    this.dispatchEvent(new CustomEvent('questionaire-inbox-select', {
      bubbles: true,
      composed: true,
      detail: { key: this.item?.key }
    }))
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

  private dispatchHomeAction (name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }))
  }

  render () {
    const item = this.item
    if (!item) return html``

    return html`
      <div class="questionaire-home-inbox-item ${this.selected ? 'selected' : ''} ${item.read ? 'is-read' : 'is-unread'}">
        <button class="questionaire-home-inbox-item-select" type="button" @click=${() => this.dispatchSelect()}>
          <span class="questionaire-home-inbox-item-icon questionaire-home-inbox-item-icon--${item.kind}">
            ${this.renderIcon(item.kind)}
          </span>
          <span><strong>${item.title}</strong><small>${item.detail}</small><em>${item.description} · ${item.read ? 'Read' : 'Unread'}</em></span>
        </button>
        <solid-ui-button class="questionaire-home-inbox-item-action" variant="ghost"
          aria-label=${item.actionLabel} title=${item.actionLabel}
          ?disabled=${Boolean(item.unavailableReason)}
          @click=${(event: Event) => {
            event.stopPropagation()
            if (!item.read) this.dispatchHomeAction('questionaire-home-mark-notification-read', item.notificationUri)
            item.listAction()
          }}>
          ${this.renderActionIcon(item.actionIcon,
            item.actionIcon === 'mail-open' ? 'Open' : item.actionIcon === 'clipboard-plus' ? 'Copy' : 'Add')}
        </solid-ui-button>
      </div>
    `
  }
}
