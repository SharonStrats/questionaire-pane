import { html, LitElement } from 'lit'
import { customElement } from 'lit/decorators.js'
import styles from './MathCelebration.styles.css'

@customElement('questionaire-math-celebration')
export default class MathCelebration extends LitElement {
  static styles = styles

  render () {
    return html`
      <div class="celebration" role="status" aria-live="polite">
        <div class="burst burst-one" aria-hidden="true"></div>
        <div class="burst burst-two" aria-hidden="true"></div>
        <div class="burst burst-three" aria-hidden="true"></div>
        <p>Perfect round!</p>
      </div>
    `
  }
}
