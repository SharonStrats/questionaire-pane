import { html } from 'lit'
import { property } from 'lit/decorators.js'
import type { LiveStore, NamedNode } from 'rdflib'
import { customElement, WebComponent } from 'solid-ui'
import { solidLogicSingleton, store as solidStore } from 'solid-logic'
import { isPublishedQuestionnaire } from '../library'
import styles from './QuestionnaireView.styles.css'

import 'solid-ui/components/button'
import '../standalone-questionnaire.css'
import '../../components/provider/QuestionaireProvider'
import '../../components/create/main-view/MainView'
import '../../components/take/main-view/MainView'
import '~icons/lucide/arrow-left'

const store = solidStore as LiveStore

@customElement('questionaire-standalone-questionnaire')
export default class QuestionnaireView extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor subject: NamedNode | undefined = undefined

  @property()
  accessor warning = ''

  private returnHome (): void {
    this.dispatchEvent(new CustomEvent('questionaire-standalone-home', {
      bubbles: true,
      composed: true
    }))
  }

  render () {
    if (!this.subject) return html``

    return html`
      <section class="questionnaire-session">
        <solid-ui-button
          class="questionnaire-session-back"
          variant="secondary"
          aria-label="Back to Home"
          @click=${this.returnHome}
        >
          <icon-lucide-arrow-left slot="icon" aria-hidden="true"></icon-lucide-arrow-left>
          Home
        </solid-ui-button>
        ${this.warning ? html`<p class="error" role="alert">${this.warning}</p>` : ''}
        <questionaire-provider
          .store=${store}
          .subject=${this.subject}
          .acl=${solidLogicSingleton.acl}
        >
          ${isPublishedQuestionnaire(store, this.subject)
            ? html`<questionaire-pane-take-main-view></questionaire-pane-take-main-view>`
            : html`<questionaire-pane-create-main-view></questionaire-pane-create-main-view>`}
        </questionaire-provider>
      </section>
    `
  }
}
