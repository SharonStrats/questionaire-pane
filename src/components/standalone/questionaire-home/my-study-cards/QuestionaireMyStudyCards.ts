import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { StudyDeckSummary } from '../QuestionaireStudyCardsSection'

import '../QuestionaireStudyCardsSection'
import 'solid-ui/components/button'
import 'solid-ui/components/error-state'
import '~icons/lucide/file-text'

@customElement('questionaire-my-study-cards')
export default class QuestionaireMyStudyCards extends WebComponent {
  @property({ attribute: false })
  accessor decks: StudyDeckSummary[] = []

  @property({ attribute: false })
  accessor status = ''

  @property({ attribute: false })
  accessor statusKind: 'info' | 'error' = 'info'

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchGenerateCards (): void {
    this.dispatchEvent(new CustomEvent('questionaire-home-generate-cards', {
      bubbles: true,
      composed: true
    }))
  }

  render () {
    return html`
      <section class="questionaire-home-my-quizzes">
        <div class="questionaire-home-my-quizzes-heading">
          <span class="questionaire-home-kicker">Your learning space</span>
          <h1>My study cards</h1>
          <p>Study sets generated from your notes and documents.</p>
          <solid-ui-button variant="primary" @click=${() => this.dispatchGenerateCards()}>
            <icon-lucide-file-text slot="left-icon" aria-hidden="true"></icon-lucide-file-text>
            Generate Study Cards
          </solid-ui-button>
        </div>
        ${this.status
          ? this.statusKind === 'error'
            ? html`<solid-ui-error-state title="Unable to load study cards" message=${this.status}></solid-ui-error-state>`
            : html`<p class="questionaire-home-status">${this.status}</p>`
          : nothing}
        <questionaire-study-cards-section .decks=${this.decks}></questionaire-study-cards-section>
      </section>
    `
  }
}
