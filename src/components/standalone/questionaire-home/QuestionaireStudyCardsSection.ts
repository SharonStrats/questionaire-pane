import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import cardFolderIcon from '../../../assets/questionnaire-home/card-folder.svg'

export type StudyDeckSummary = {
  uri: string
  title: string
  cardCount: number
  completedCardCount: number
  score?: number
  owned?: boolean
}

@customElement('questionaire-study-cards-section')
export default class QuestionaireStudyCardsSection extends WebComponent {
  @property({ attribute: false })
  accessor decks: StudyDeckSummary[] = []

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchAction (name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, {
      bubbles: true,
      composed: true,
      detail
    }))
  }

  render () {
    return html`
      <section class="questionaire-home-study-section" aria-labelledby="study-cards">
        <div class="questionaire-home-study-heading">
          <div class="questionaire-home-study-title">
            <span class="questionaire-home-study-title-icon"><icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text></span>
            <span><h2 id="study-cards">Study cards</h2><p>Quick sets made from your notes and documents</p></span>
          </div>
          <button class="questionaire-home-study-generate" type="button"
            @click=${() => this.dispatchAction('questionaire-home-generate-cards')}>
            <span aria-hidden="true">＋</span> Generate new
          </button>
        </div>
        ${this.decks.length ? html`
          <div class="questionaire-home-study-deck-grid">
            ${this.decks.map((deck, index) => html`
              <article class="questionaire-home-study-deck-card questionaire-home-study-deck-card--${index % 2 ? 'teal' : 'purple'}">
                <div class="questionaire-home-study-deck-art"><icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text></div>
                <div class="questionaire-home-study-deck-copy">
                  <span class="questionaire-home-study-badge">${deck.title.toLocaleLowerCase().includes('physics') ? 'PHYSICS' : 'STUDY SET'}</span>
                  ${deck.score !== undefined ? html`<span class="questionaire-home-average questionaire-home-average--study">Score ${deck.score}%</span>` : nothing}
                  <span class="questionaire-home-study-source"><icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text>${deck.title.toLocaleLowerCase().endsWith('.pptx') ? 'PowerPoint' : 'Notes'}</span>
                  <strong>${deck.title}</strong>
                  <small>${deck.completedCardCount} of ${deck.cardCount} completed</small>
                  <div class="questionaire-home-study-deck-actions">
                    <button type="button" aria-label=${`Open ${deck.title}`}
                      @click=${() => this.dispatchAction('questionaire-home-open-study-deck', deck.uri)}>
                      <icon-lucide-arrow-right aria-hidden="true"></icon-lucide-arrow-right>
                    </button>
                    ${deck.owned ? html`<button class="questionaire-home-study-share-button" type="button" aria-label=${`Share ${deck.title}`}
                      @click=${() => this.dispatchAction('questionaire-home-share-study-deck', deck.uri)}>
                      <icon-lucide-share-2 aria-hidden="true"></icon-lucide-share-2>
                    </button>` : nothing}
                  </div>
                </div>
              </article>
            `)}
          </div>
        ` : html`<div class="questionaire-home-study-empty">
          <div class="questionaire-home-study-icon"><img src=${cardFolderIcon} alt="" aria-hidden="true"></div>
          <div>
            <strong>Your study cards live separately from quizzes</strong>
            <span>Generate a set, review every card, then save the accepted cards to your Pod.</span>
          </div>
          <button type="button" @click=${() => this.dispatchAction('questionaire-home-generate-cards')}>
            Open generator <span aria-hidden="true">→</span>
          </button>
        </div>`}
      </section>
    `
  }
}
