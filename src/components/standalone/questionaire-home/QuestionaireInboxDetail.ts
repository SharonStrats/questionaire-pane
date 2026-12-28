import { html, nothing, type PropertyValues } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, utils, WebComponent } from 'solid-ui'
import { store } from 'solid-logic'
import { sym } from 'rdflib'
import { getWebIdName } from '../../../standalone/library'
import type { InboxItem } from './inboxTypes'
import styles from './QuestionaireInboxDetail.styles.css'

import 'solid-ui/components/button'
import '~icons/lucide/check-check'
import '~icons/lucide/copy'
import '~icons/lucide/file-check-corner'
import '~icons/lucide/message-circle-more'
import '~icons/lucide/playing-cards-fan'
import '~icons/lucide/shield-check'
import '~icons/lucide/trash-2'
import '~icons/lucide/user-round-check'

@customElement('questionaire-inbox-detail')
export default class QuestionaireInboxDetail extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor item: InboxItem | undefined

  @state()
  accessor personName = 'Someone'

  private requesterRequest = 0

  private getWebIdFallbackName (webId: string): string {
    try {
      const url = new URL(webId)
      const path = url.pathname.split('/').filter(Boolean)
      const fragment = url.hash.slice(1)
      const profileIndex = path.findIndex(segment => ['profile', 'card'].includes(segment.toLocaleLowerCase()))
      const value = fragment && !['me', 'you'].includes(fragment.toLocaleLowerCase())
        ? fragment
        : profileIndex > 0
          ? path[profileIndex - 1]
          : path[path.length - 1] || url.hostname
      if (value) return decodeURIComponent(value).replace(/[-_]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())
    } catch {
      // The caller handles non-URL identifiers before reaching this method.
    }
    return webId
  }

  protected willUpdate (changed: PropertyValues<this>): void {
    super.willUpdate(changed)
    if (!changed.has('item')) return
    const personWebId = this.item && (this.item.kind === 'access-request' || this.item.kind === 'message')
      ? this.item.detail
      : undefined
    const request = ++this.requesterRequest
    this.personName = 'Someone'
    if (!personWebId) return
    try {
      new URL(personWebId)
    } catch {
      this.personName = this.getWebIdFallbackName(personWebId)
      return
    }
    const webId = sym(personWebId)
    const fallbackName = this.getWebIdFallbackName(personWebId)
    this.personName = fallbackName
    getWebIdName(store, webId).then((name) => {
      if (request === this.requesterRequest) this.personName = name || fallbackName || utils.label(webId)
    }).catch(() => {
      // Keep the readable WebID-derived name when the profile cannot be fetched.
    })
  }

  private dispatchAction (name: string): void {
    this.dispatchEvent(new CustomEvent(name, {
      bubbles: true,
      composed: true,
      detail: { notificationUri: this.item?.notificationUri }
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

  private renderPrimaryAction (item: InboxItem) {
    if (item.kind === 'access-request') {
      return html`
        <solid-ui-button variant="primary" @click=${() => {
          if (!item.read) this.dispatchAction('questionaire-inbox-acknowledge')
          item.action()
        }}>
          <icon-lucide-copy slot="left-icon" aria-hidden="true"></icon-lucide-copy>
          Copy WebID
        </solid-ui-button>
      `
    }

    const actionLabel = item.entry && !item.entry.stored && !item.unavailableReason
      ? 'Add to My quizzes'
      : item.deck && !item.deck.stored && !item.unavailableReason
        ? 'Store for me'
        : item.kind === 'study-task' && !item.unavailableReason
          ? 'Add to Study Planner'
        : item.unavailableReason
          ? 'Unavailable'
          : item.kind === 'message' ? 'Open chat' : 'Open study cards'
    const action = item.entry && !item.entry.stored && !item.unavailableReason
      ? item.listAction
      : item.deck && !item.deck.stored && !item.unavailableReason
        ? item.listAction
        : item.kind === 'study-task' && !item.unavailableReason
          ? item.listAction
        : item.action

    return html`
      <solid-ui-button variant="primary" ?disabled=${Boolean(item.unavailableReason)} @click=${action}>
        ${actionLabel}
      </solid-ui-button>
    `
  }

  private renderNotification (item: InboxItem) {
    const title = item.kind === 'access-request'
      ? item.title.replace(/\s+access request$/i, '')
      : item.kind === 'message' ? '' : item.title
    const isChatInvitation = item.kind === 'message' && item.title.toLocaleLowerCase().includes('invited')
    const summary = isChatInvitation
      ? `${this.personName} has invited you to a chat.`
      : item.kind === 'message' ? item.title : item.detail
    const description = item.unavailableReason ?? (item.kind === 'message'
      ? 'Open the chat to reply and continue the conversation.'
      : item.kind === 'study-task'
        ? 'Add this assignment to your own Study Planner. The sender cannot write to your Pod.'
      : item.kind === 'access-request'
        ? `${this.personName} would like viewer access to this quiz collection.`
        : item.kind === 'quiz'
          ? 'Save this questionnaire to your library or open it now.'
          : 'Save a reference to these study cards in your library or open them now.')

    return html`
      <div class="request-heading">
        <small>${item.description}</small>
        <span>${item.read ? 'Acknowledged' : 'New notification'}</span>
      </div>
      ${title ? html`<h2>${title}</h2>` : nothing}
      ${item.kind === 'access-request'
        ? html`
          <div class="request-message-card">
            <icon-lucide-shield-check aria-hidden="true"></icon-lucide-shield-check>
            <span>${this.personName} requests viewer access to this quiz collection.</span>
          </div>
        `
        : item.kind === 'study-task'
          ? html`
            <blockquote>${item.title}</blockquote>
            <p>${item.detail}</p>
          `
          : html`<blockquote>${summary}</blockquote>`}
      <p>${description}</p>
      <div class="detail-actions detail-actions--request">
        ${this.renderPrimaryAction(item)}
        ${!item.read ? html`
          <solid-ui-button variant="secondary" aria-label="Acknowledge" title="Acknowledge"
            @click=${() => this.dispatchAction('questionaire-inbox-acknowledge')}>
            <icon-lucide-check-check slot="icon" aria-hidden="true"></icon-lucide-check-check>
          </solid-ui-button>
        ` : nothing}
        <solid-ui-button variant="secondary" aria-label="Remove from inbox" title="Remove from inbox"
          @click=${() => this.dispatchAction('questionaire-inbox-dismiss')}>
          <icon-lucide-trash-2 slot="icon" aria-hidden="true"></icon-lucide-trash-2>
        </solid-ui-button>
      </div>
      ${item.kind === 'access-request'
        ? html`<p class="help">Copy the WebID, then use Manage Access on the collection to grant permission.</p>`
        : nothing}
    `
  }

  protected render () {
    const item = this.item
    if (!item) return html``

    return html`
      <div class="detail">
        <span class="detail-icon detail-icon--${item.kind}">
          ${this.renderIcon(item.kind)}
        </span>
        ${this.renderNotification(item)}
      </div>
    `
  }
}
