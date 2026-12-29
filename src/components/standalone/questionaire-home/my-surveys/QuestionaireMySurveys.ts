import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { QuestionnaireEntry } from '../../../../standalone/library'

import '../QuestionaireTakeSection'
import 'solid-ui/components/button'
import 'solid-ui/components/error-state'
import '~icons/lucide/square-pen'

@customElement('questionaire-my-surveys')
export default class QuestionaireMySurveys extends WebComponent {
  @property({ attribute: false })
  accessor entries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor publishedEntries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor quizAverages: Record<string, number> = {}

  @property({ attribute: false })
  accessor liveGameEndpoint = ''

  @property({ attribute: false })
  accessor status = ''

  @property({ attribute: false })
  accessor statusKind: 'info' | 'error' = 'info'

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private createSurvey (): void {
    this.dispatchEvent(new CustomEvent('questionaire-home-create', {
      bubbles: true,
      composed: true,
      detail: { format: 'survey' }
    }))
  }

  render () {
    return html`
      <section class="questionaire-home-my-quizzes">
        <div class="questionaire-home-my-quizzes-heading">
          <span class="questionaire-home-kicker">Your learning space</span>
          <h1>My surveys</h1>
          <p>Surveys you create and manage for responses.</p>
          <solid-ui-button variant="primary" @click=${() => this.createSurvey()}>
            <icon-lucide-square-pen slot="left-icon" aria-hidden="true"></icon-lucide-square-pen>
            Create Survey
          </solid-ui-button>
        </div>
        ${this.status
          ? this.statusKind === 'error'
            ? html`<solid-ui-error-state title="Unable to load surveys" message=${this.status}></solid-ui-error-state>`
            : html`<p class="questionaire-home-status">${this.status}</p>`
          : nothing}
        <questionaire-take-section
          .entries=${this.entries}
          .publishedEntries=${this.publishedEntries}
          .quizAverages=${this.quizAverages}
          .liveGameEndpoint=${this.liveGameEndpoint}
          sectionTitle="Surveys to take"
          sectionDescription="Published surveys ready to start"
          emptyTitle="No surveys are ready yet"
          emptyDescription="Create a survey or ask someone to share one with you."
          .showAll=${true}
        ></questionaire-take-section>
      </section>
    `
  }
}
