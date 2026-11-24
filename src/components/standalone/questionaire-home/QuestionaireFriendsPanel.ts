import { html, nothing } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'

export type FriendSummary = {
  uri: string
  name: string
  nickname?: string
  jobTitle?: string
  organization?: string
  location?: string
  pronouns?: string
}

export type FriendSearchResult = { uri: string, name: string, photo?: string }

@customElement('questionaire-friends-panel')
export default class QuestionaireFriendsPanel extends WebComponent {
  @property({ attribute: false })
  accessor friends: FriendSummary[] = []

  @property({ attribute: false })
  accessor searchResults: FriendSearchResult[] = []

  @property({ attribute: false })
  accessor searchStatus = ''

  @state()
  private accessor searchQuery = ''

  private searchTimer?: ReturnType<typeof setTimeout>

  protected createRenderRoot (): HTMLElement {
    return this
  }

  disconnectedCallback (): void {
    clearTimeout(this.searchTimer)
    super.disconnectedCallback()
  }

  private dispatchHomeAction (name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }))
  }

  render () {
    const availableResults = this.searchResults.filter(result =>
      !this.friends.some(friend => friend.uri === result.uri)
    )
    return html`
      <div class="questionaire-home-friends-backdrop" role="presentation"
        @click=${(event: Event) => {
          if (event.target === event.currentTarget) this.dispatchHomeAction('questionaire-home-close-friends')
        }}>
        <section class="questionaire-home-friends-panel" role="dialog" aria-modal="true" aria-labelledby="friends-panel-title">
          <div class="questionaire-home-friends-panel-heading">
            <div><span class="questionaire-home-kicker">Your social space</span><h2 id="friends-panel-title">Friends</h2></div>
            <button type="button" aria-label="Close friends"
              @click=${() => this.dispatchHomeAction('questionaire-home-close-friends')}>×</button>
          </div>
          <p>These are the people linked from your profile with <code>foaf:knows</code>. Search your contacts and friends by name, or enter an exact WebID URL.</p>
          <div class="questionaire-home-friend-search">
            <input type="search" .value=${this.searchQuery}
              @input=${(event: Event) => {
                this.searchQuery = (event.target as HTMLInputElement).value
                clearTimeout(this.searchTimer)
                this.searchTimer = setTimeout(() => {
                  this.dispatchHomeAction('questionaire-home-search-friends', this.searchQuery)
                }, 250)
              }} placeholder="Name or WebID" aria-label="Search contacts and friends">
          </div>
          ${this.searchStatus ? html`<p class="questionaire-home-friend-search-status">${this.searchStatus}</p>` : nothing}
          ${availableResults.length ? html`<div class="questionaire-home-friend-results">
            ${availableResults.map((result, index) => html`<div class="questionaire-home-friend-result">
              <span class="questionaire-home-friend-avatar questionaire-home-friend-avatar--${index % 6}">
                <span>${result.name.slice(0, 2).toUpperCase()}</span>
                ${result.photo ? html`<img src=${result.photo} alt="" @error=${(event: Event) => {
                  (event.target as HTMLImageElement).style.display = 'none'
                }}>` : nothing}
              </span>
              <div><strong>${result.name}</strong><code>${result.uri}</code></div>
              <button type="button" @click=${() => this.dispatchHomeAction('questionaire-home-add-friend', result.uri)}>Add</button>
            </div>`)}
          </div>` : nothing}
          ${this.friends.length
            ? html`<div class="questionaire-home-friend-list">
                ${this.friends.map((friend, index) => html`
                  <a href=${friend.uri} target="_blank" rel="noreferrer"
                    class="questionaire-home-friend-row questionaire-home-friend-row--${index % 6}">
                    <span>${friend.name.slice(0, 2).toUpperCase()}</span>
                    <div><strong>${friend.name}${friend.nickname ? ` (${friend.nickname})` : ''}</strong>
                      <small>${friend.jobTitle || friend.organization || friend.location || ''}</small>
                      <code>${friend.uri}</code>
                    </div>
                  </a>
                `)}
              </div>`
            : html`<div class="questionaire-home-friends-empty">
                <strong>No outgoing friends found</strong>
                <span>Check the Friends pane for incoming requests and mutual connections.</span>
              </div>`}
        </section>
      </div>
    `
  }
}
