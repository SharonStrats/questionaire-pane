import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'

import '~icons/lucide/inbox'
import '~icons/lucide/user-round-check'

type AccessRequestState = 'idle' | 'sending' | 'sent' | 'error'

@customElement('questionaire-home-access-actions')
export default class QuestionaireHomeAccessActions extends WebComponent {
  @property({ type: Number })
  accessor sharedCount = 0

  @property({ attribute: false })
  accessor accessRequestState: AccessRequestState = 'idle'

  @property({ attribute: false })
  accessor accessRequestMessage = ''

  @property({ type: Boolean })
  accessor addingShared = false

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchAction (name: string): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }))
  }

  render () {
    return html`
      <section class="questionaire-home-home-actions" aria-label="Home actions">
        ${this.sharedCount ? html`
          <article class="questionaire-home-home-action questionaire-home-home-action--shared">
            <span class="questionaire-home-home-action-icon" aria-hidden="true">
              <icon-lucide-inbox></icon-lucide-inbox>
            </span>
            <div class="questionaire-home-access-request-copy">
              <span class="questionaire-home-kicker">New shares</span>
              <strong>${this.sharedCount} item${this.sharedCount === 1 ? '' : 's'} ready for your library</strong>
              <small>Add shared quizzes and study cards together, or review them in your Inbox.</small>
            </div>
            <button type="button" ?disabled=${this.addingShared}
              @click=${() => this.dispatchAction('questionaire-home-store-all-shared')}>
              ${this.addingShared ? 'Adding…' : 'Add all'}
            </button>
          </article>
        ` : nothing}
        <article class="questionaire-home-access-request">
          <span class="questionaire-home-access-request-icon">
            <icon-lucide-user-round-check aria-hidden="true"></icon-lucide-user-round-check>
          </span>
          <div>
            <strong>Need access to Grade 9 Chemistry quizzes?</strong>
            <span>Send a request with your WebID to the quiz administrator.</span>
            ${this.accessRequestMessage ? html`<small class="questionaire-home-access-request-message questionaire-home-access-request-message--${this.accessRequestState}">${this.accessRequestMessage}</small>` : nothing}
          </div>
          <button type="button" ?disabled=${this.accessRequestState === 'sending' || this.accessRequestState === 'sent'}
            @click=${() => this.dispatchAction('questionaire-home-request-access')}>
            ${this.accessRequestState === 'sending' ? 'Sending…' : this.accessRequestState === 'sent' ? 'Requested' : 'Request access'}
          </button>
        </article>
      </section>
    `
  }
}
