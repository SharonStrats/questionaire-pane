import { html, LitElement } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import type { PokemonProgress } from '../../../service/pokemonProgress'
import styles from './PokemonCelebration.styles.css'

@customElement('questionaire-pokemon-celebration')
export default class PokemonCelebration extends LitElement {
  static styles = styles

  @property({ attribute: false })
  accessor progress!: PokemonProgress

  @property({ type: Number })
  accessor percentage = 90

  private removalTimer: ReturnType<typeof setTimeout> | undefined

  protected firstUpdated (): void {
    this.removalTimer = setTimeout(() => this.remove(), 4500)
  }

  disconnectedCallback (): void {
    if (this.removalTimer) clearTimeout(this.removalTimer)
    super.disconnectedCallback()
  }

  render () {
    const pokemon = this.progress?.pokemon
    if (!pokemon) return html``
    return html`
      <div class="celebration" role="status" aria-live="polite">
        <div class="card">
          <div class="sparkles" aria-hidden="true">✦ ✧ ✦</div>
          <img src=${pokemon.sprite ?? ''} alt="">
          <strong>Great work!</strong>
          <span>${this.percentage}% correct</span>
          <small>${pokemon.name} is celebrating with you!</small>
        </div>
      </div>
    `
  }
}
