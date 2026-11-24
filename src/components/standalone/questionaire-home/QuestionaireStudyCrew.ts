import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { FriendSummary } from './QuestionaireFriendsPanel'

@customElement('questionaire-study-crew')
export default class QuestionaireStudyCrew extends WebComponent {
  @property({ attribute: false })
  accessor friends: FriendSummary[] = []

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchOpenFriends (): void {
    this.dispatchEvent(new CustomEvent('questionaire-home-open-friends', {
      bubbles: true,
      composed: true
    }))
  }

  render () {
    return html`
      <section class="questionaire-home-crew-card">
        <div class="questionaire-home-crew-title">
          <span aria-hidden="true"><icon-lucide-users></icon-lucide-users></span>
          <div><h2>Your study crew</h2><p>Learning is better together</p></div>
        </div>
        <div class="questionaire-home-crew-avatars">
          ${this.friends.slice(0, 4).map((friend, index) => html`
            <a href=${friend.uri} target="_blank" rel="noreferrer"
              class="questionaire-home-crew-avatar questionaire-home-crew-avatar--${index % 3}"
              title=${`${friend.name} — ${friend.uri}`}>${friend.name.slice(0, 2).toUpperCase()}</a>
          `)}
          <button type="button" aria-label="Open friends" @click=${this.dispatchOpenFriends}>+</button>
        </div>
        ${this.friends.length
          ? html`<p class="questionaire-home-crew-summary">${this.friends.length} friend${this.friends.length === 1 ? '' : 's'} connected</p>`
          : html`<p class="questionaire-home-crew-summary">Connect with friends to learn together</p>`}
        <button class="questionaire-home-crew-action" type="button" @click=${this.dispatchOpenFriends}>
          <span><icon-lucide-user-plus aria-hidden="true"></icon-lucide-user-plus> Find friends</span>
          <span aria-hidden="true">→</span>
        </button>
      </section>
    `
  }
}
