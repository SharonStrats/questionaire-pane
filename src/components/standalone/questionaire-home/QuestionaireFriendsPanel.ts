import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import 'solid-ui/components/button'
import 'solid-ui/components/people-picker'
import '~icons/lucide/trash-2'

export type FriendSummary = {
  uri: string
  name: string
  photo?: string
  nickname?: string
  jobTitle?: string
  organization?: string
  location?: string
  pronouns?: string
}

@customElement('questionaire-friends-panel')
export default class QuestionaireFriendsPanel extends WebComponent {
  @property({ attribute: false })
  accessor friends: FriendSummary[] = []

  @property({ attribute: false })
  accessor status = ''

  @property({ type: Boolean })
  accessor busy = false

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchHomeAction (name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }))
  }

  private onPersonSelected (event: Event): void {
    const value = (event as CustomEvent<{ option?: { value?: unknown } }>).detail?.option?.value
    if (typeof value !== 'string' || !value) return
    if (this.friends.some(friend => friend.uri === value)) {
      this.status = 'This person is already your friend.'
      return
    }
    this.dispatchHomeAction('questionaire-home-add-friend', value)
  }

  render () {
    return html`
      <div class="questionaire-home-friends-backdrop" role="presentation"
        @click=${(event: Event) => {
          if (event.target === event.currentTarget) this.dispatchHomeAction('questionaire-home-close-friends')
        }}>
        <section class="questionaire-home-friends-panel" role="dialog" aria-modal="true" aria-labelledby="friends-panel-title">
          <div class="questionaire-home-friends-panel-heading">
            <div><span class="questionaire-home-kicker">Your social space</span><h2 id="friends-panel-title">Friends</h2></div>
            <solid-ui-button type="button" variant="ghost" aria-label="Close friends"
              @click=${() => this.dispatchHomeAction('questionaire-home-close-friends')}>×
            </solid-ui-button>
          </div>
          <p>These are the people linked from your profile with <code>foaf:knows</code>. Search your contacts and friends by name, or enter an exact WebID URL.</p>
          <div class="questionaire-home-friend-search">
            <solid-ui-people-picker
              .directorySources=${['contacts', 'friends']}
              label="Add a friend"
              placeholder="Name or WebID"
              ?disabled=${this.busy}
              @person-selected=${this.onPersonSelected}></solid-ui-people-picker>
          </div>
          ${this.status ? html`<p class="questionaire-home-friend-search-status" role="status">${this.status}</p>` : nothing}
          ${this.friends.length
            ? html`<div class="questionaire-home-friend-list">
                ${this.friends.map((friend, index) => html`
                  <div class="questionaire-home-friend-row questionaire-home-friend-row--${index % 6}">
                    <a href=${friend.uri} target="_blank" rel="noreferrer">
                      <span class="questionaire-home-friend-avatar">
                        <span>${friend.name.slice(0, 2).toUpperCase()}</span>
                        ${friend.photo ? html`<img src=${friend.photo} alt="" @error=${(event: Event) => {
                          (event.target as HTMLImageElement).style.display = 'none'
                        }}>` : nothing}
                      </span>
                      <div><span class="questionaire-home-friend-name">${friend.name}${friend.nickname ? ` (${friend.nickname})` : ''}</span>
                        <small>${friend.jobTitle || friend.organization || friend.location || ''}</small>
                        <code>${friend.uri}</code>
                      </div>
                    </a>
                    <solid-ui-button type="button" class="questionaire-home-friend-remove" variant="ghost" aria-label=${`Remove ${friend.name}`}
                      @click=${() => this.dispatchHomeAction('questionaire-home-remove-friend', friend.uri)}>
                      <icon-lucide-trash-2 aria-hidden="true"></icon-lucide-trash-2>
                    </solid-ui-button>
                  </div>
                `)}
              </div>`
            : html`<div class="questionaire-home-friends-empty">
                <span class="questionaire-home-friends-empty-title">No outgoing friends found</span>
                <span>Check the Friends pane for incoming requests and mutual connections.</span>
              </div>`}
        </section>
      </div>
    `
  }
}
