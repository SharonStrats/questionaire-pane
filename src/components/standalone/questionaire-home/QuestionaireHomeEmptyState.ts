import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import emptyIcon from '../../../assets/questionnaire-home/empty.svg'
import emptySearchIcon from '../../../assets/questionnaire-home/empty-search.svg'
import emptyPlusIcon from '../../../assets/questionnaire-home/empty-plus.svg'
import { pokemonForPoints, type PokemonProgress } from '../../../service/pokemonProgress'
import type { FriendSummary } from './QuestionaireFriendsPanel'

import './QuestionaireStudyCrew'
import '~icons/lucide/check'
import '~icons/lucide/folder'
import '~icons/lucide/play'
import '~icons/lucide/users'

type EmptyStateVariant = 'library' | 'home' | 'shared'

@customElement('questionaire-home-empty-state')
export default class QuestionaireHomeEmptyState extends WebComponent {
  @property({ type: String })
  accessor variant: EmptyStateVariant = 'library'

  @property({ type: Boolean })
  accessor workspaceReady = false

  @property({ type: Boolean })
  accessor workspaceCreated = false

  @property({ attribute: false })
  accessor pokemonProgress: PokemonProgress | undefined

  @property({ attribute: false })
  accessor friends: FriendSummary[] = []

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchAction (name: string): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }))
  }

  private renderButton (label: string, icon: string, action: string, primary = false) {
    return html`
      <button class="questionaire-home-button ${primary ? 'questionaire-home-button--primary' : ''}" type="button"
        @click=${() => this.dispatchAction(action)}>
        <img src=${icon} alt="" aria-hidden="true">
        ${label}
      </button>
    `
  }

  private renderLibraryEmpty () {
    return html`
      <section class="questionaire-home-empty">
        <div class="questionaire-home-empty-icon"><img src=${emptyIcon} alt="" aria-hidden="true"></div>
        <h2>Create your first questionnaire</h2>
        <p>Start a quiz or survey, or search your Pod for something you made before. We will help you choose where it lives.</p>
        <div class="questionaire-home-empty-actions">
          ${this.renderButton('Search my Pod', emptySearchIcon, 'questionaire-home-search')}
          ${this.renderButton('Create questionnaire', emptyPlusIcon, 'questionaire-home-create', true)}
        </div>
      </section>
    `
  }

  private renderHomeEmpty () {
    const companion = this.pokemonProgress?.pokemon ?? pokemonForPoints(0)
    return html`
      <div class="questionaire-home-empty-home">
        <section class="questionaire-home-empty-hero">
          <div>
            <span class="questionaire-home-kicker">✦ &nbsp; Welcome to Solid Learn</span>
            <h1>Your learning space<br>is ready</h1>
            <p>Start with a quiz, bring in your notes, or connect with a friend.</p>
          </div>
          <div class="questionaire-home-empty-hero-art">
            <span class="questionaire-home-empty-hero-play" aria-hidden="true"><icon-lucide-play></icon-lucide-play></span>
            <span class="questionaire-home-empty-hero-friends" aria-hidden="true"><icon-lucide-users></icon-lucide-users></span>
            ${this.pokemonProgress?.pendingChoices.length
              ? html`
                <button class="questionaire-home-empty-hero-pokemon questionaire-home-empty-hero-pokemon--actionable"
                  type="button"
                  aria-label=${`Choose your new Pokémon companion; current companion ${companion.name}, level ${companion.level}`}
                  @click=${() => this.dispatchAction('questionaire-home-resume-pokemon-choice')}>
                  <img src=${companion.sprite ?? ''} alt="">
                  <span><strong>${companion.name}</strong><small>Level ${companion.level}</small></span>
                  <em>Choose your Pokémon</em>
                </button>
              `
              : html`
                <div class="questionaire-home-empty-hero-pokemon" role="img" aria-label=${`${companion.name}, Level ${companion.level}`}>
                  <img src=${companion.sprite ?? ''} alt="">
                  <span><strong>${companion.name}</strong><small>Level ${companion.level}</small></span>
                </div>
              `}
          </div>
        </section>
        ${!this.workspaceReady || this.workspaceCreated ? html`
          <section class="questionaire-home-empty-setup ${this.workspaceCreated ? 'questionaire-home-empty-setup--connected' : ''}">
            <span class="questionaire-home-empty-icon questionaire-home-empty-icon--purple">${this.workspaceCreated ? html`<icon-lucide-check></icon-lucide-check>` : html`<icon-lucide-folder></icon-lucide-folder>`}</span>
            <div><span class="questionaire-home-kicker">${this.workspaceCreated ? 'Ready to learn' : 'One quick setup'}</span><h2>${this.workspaceCreated ? 'Questionnaire workspace connected' : 'Create your questionnaire workspace'}</h2><p>${this.workspaceCreated ? 'Home / Questionnaires · Private' : 'Choose a private place in your Solid Pod for quizzes, responses and study cards.'}</p></div>
            <button type="button" @click=${() => this.dispatchAction('questionaire-home-create-workspace')} ?disabled=${this.workspaceReady}>${this.workspaceCreated ? html`<icon-lucide-check></icon-lucide-check> Created` : html`Create workspace <span aria-hidden="true">＋</span>`}</button>
          </section>
        ` : nothing}
        <section class="questionaire-home-empty-library">
          <div class="questionaire-home-empty-section-heading"><span class="questionaire-home-empty-icon questionaire-home-empty-icon--purple"><icon-lucide-folder></icon-lucide-folder></span><span><h2>Your library</h2><p>Things you save or create will live here</p></span></div>
          <div class="questionaire-home-empty-library-cards">
            <div><strong>0</strong><span><b>My quizzes</b><small>Quizzes you create or save</small></span><button type="button" @click=${() => this.dispatchAction('questionaire-home-create')}>＋ Create</button></div>
            <div><strong>0</strong><span><b>Study cards</b><small>Card sets made from your notes</small></span><button type="button" @click=${() => this.dispatchAction('questionaire-home-generate-cards')}>＋ Generate</button></div>
          </div>
        </section>
        <questionaire-study-crew .friends=${this.friends}></questionaire-study-crew>
      </div>
    `
  }

  private renderSharedEmpty () {
    return html`
      <section class="questionaire-home-empty">
        <div class="questionaire-home-empty-icon"><img src=${emptyIcon} alt="" aria-hidden="true"></div>
        <h2>Nothing has been shared with you yet</h2>
        <p>When someone shares a published questionnaire with you, it will appear here.</p>
      </section>
    `
  }

  render () {
    return this.variant === 'home'
      ? this.renderHomeEmpty()
      : this.variant === 'shared'
        ? this.renderSharedEmpty()
        : this.renderLibraryEmpty()
  }
}
