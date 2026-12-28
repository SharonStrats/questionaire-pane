import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { PokemonProgress } from '../../../service/pokemonProgress'
import plusIcon from '../../../assets/questionnaire-home/plus.svg'
import workspaceIcon from '../../../assets/questionnaire-home/workspace.svg'
import '~icons/lucide/layers-3'

@customElement('questionaire-learning-space-header')
export default class QuestionaireLearningSpaceHeader extends WebComponent {
  @property({ type: Boolean })
  accessor workspaceReady = false

  @property({ type: Boolean })
  accessor showEmpty = false

  @property({ attribute: false })
  accessor pokemonProgress: PokemonProgress | undefined

  @property({ type: Boolean })
  accessor showCreateQuestionnaire = true

  @property({ type: Boolean })
  accessor showCreateWritingPractice = false

  @property({ type: Boolean })
  accessor showCreateStudyModule = false

  @property({ type: Boolean })
  accessor showPokemon = true

  @property({ type: String })
  accessor kicker = 'Your learning space'

  @property({ type: String })
  accessor description = 'Take a quiz, make one of your own, or turn your notes into study cards.'

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchAction (name: string): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }))
  }

  render () {
    if (this.showEmpty) return html``
    const companion = this.pokemonProgress?.pokemon
    const pendingChoices = this.pokemonProgress?.pendingChoices ?? []
    return html`
      <div class="questionaire-home-heading-row">
        <div>
          <span class="questionaire-home-kicker">${this.kicker}</span>
          <p class="questionaire-home-description">${this.description}</p>
        </div>
        <div class="questionaire-home-heading-actions">
          <button class="questionaire-home-button" type="button"
            @click=${() => this.dispatchAction('questionaire-home-generate-cards')}>
            <icon-lucide-playing-cards-fan aria-hidden="true"></icon-lucide-playing-cards-fan>
            Generate study cards
          </button>
          ${this.showCreateQuestionnaire ? html`
            <button class="questionaire-home-button questionaire-home-button--primary" type="button"
              @click=${() => this.dispatchAction('questionaire-home-create')}>
              <img src=${plusIcon} alt="" aria-hidden="true">
              Create questionnaire
            </button>
          ` : nothing}
          ${this.showCreateWritingPractice ? html`
            <button class="questionaire-home-button questionaire-home-button--primary" type="button"
              @click=${() => this.dispatchAction('questionaire-home-create-writing-practice')}>
              <img src=${plusIcon} alt="" aria-hidden="true">
              Create writing practice
            </button>
          ` : nothing}
          ${this.showCreateStudyModule ? html`
            <button class="questionaire-home-button questionaire-home-button--primary" type="button"
              @click=${() => this.dispatchAction('questionaire-home-open-study-module-creator')}>
              <icon-lucide-layers-3 aria-hidden="true"></icon-lucide-layers-3>
              Create study module
            </button>
          ` : nothing}
        </div>
        ${companion && this.showPokemon ? html`
          <button class="questionaire-home-pokemon" type="button"
            ?disabled=${pendingChoices.length === 0}
            aria-label=${pendingChoices.length
              ? `Choose your new Pokémon companion; current companion ${companion.name}, level ${companion.level}`
              : `Current Pokémon companion ${companion.name}, level ${companion.level}`}
            @click=${() => this.dispatchAction('questionaire-home-resume-pokemon-choice')}>
            <img src=${companion.sprite ?? ''} alt=${`${companion.name}, Level ${companion.level}`}>
            <span><strong>${companion.name}</strong><small>Level ${companion.level}</small></span>
            ${pendingChoices.length ? html`<em>Choose your Pokémon</em>` : nothing}
          </button>
        ` : nothing}
      </div>
      <div class="questionaire-home-workspace-banner">
        <div class="questionaire-home-workspace-icon"><img src=${workspaceIcon} alt="" aria-hidden="true"></div>
        <div class="questionaire-home-workspace-copy">
          <strong>${this.workspaceReady ? 'Questionnaires workspace connected' : 'No dedicated workspace yet'}</strong>
          <span>${this.workspaceReady
            ? 'New questionnaires can be saved to Home / Questionnaires automatically.'
            : 'You can create one the next time you make a questionnaire, or choose any Pod folder.'}</span>
        </div>
      </div>
    `
  }
}
