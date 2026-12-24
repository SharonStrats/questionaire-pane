import { html } from 'lit'
import { property } from 'lit/decorators.js'
import type { LiveStore, NamedNode } from 'rdflib'
import { customElement, WebComponent } from 'solid-ui'
import styles from './LiveQuizView.styles.css'

import 'solid-ui/components/button'
import '../../components/standalone/live-quiz/LiveQuiz'
import '~icons/lucide/arrow-left'

@customElement('questionaire-standalone-live-quiz')
export default class LiveQuizView extends WebComponent {
  static styles = styles

  @property()
  accessor endpoint = ''

  @property()
  accessor ticketEndpoint = ''

  @property({ attribute: false })
  accessor store: LiveStore | undefined = undefined

  @property({ attribute: false })
  accessor subject: NamedNode | undefined = undefined

  @property()
  accessor title = ''

  @property({ type: Number })
  accessor questionCount = 0

  private returnHome (): void {
    this.dispatchEvent(new CustomEvent('questionaire-standalone-home', {
      bubbles: true,
      composed: true
    }))
  }

  render () {
    return html`
      <section class="live-quiz">
        <solid-ui-button class="home-button" variant="secondary" aria-label="Back to Home" @click=${this.returnHome}>
          <icon-lucide-arrow-left slot="icon" aria-hidden="true"></icon-lucide-arrow-left>
          Home
        </solid-ui-button>
        ${this.store && this.subject
          ? html`
            <questionaire-live-quiz
              .endpoint=${this.endpoint}
              .ticketEndpoint=${this.ticketEndpoint}
              .quizUri=${this.subject.uri}
              .quizTitle=${this.title}
              .questionCount=${this.questionCount}
              .store=${this.store}
            ></questionaire-live-quiz>
          `
          : html``}
      </section>
    `
  }
}
