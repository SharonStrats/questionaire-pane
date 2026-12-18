import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'

import '~icons/lucide/inbox'

@customElement('questionaire-home-access-actions')
export default class QuestionaireHomeAccessActions extends WebComponent {
  @property({ type: Number })
  accessor sharedCount = 0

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
      </section>
    `
  }
}
