import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { QuestionnaireEntry } from '../../../../standalone/library'

import '../QuestionaireFileLibrary'
import '../QuestionaireHomeEmptyState'
import 'solid-ui/components/button'
import 'solid-ui/components/spinner'
import 'solid-ui/components/error-state'
import '~icons/lucide/square-pen'

@customElement('questionaire-my-questionnaires')
export default class QuestionaireMyQuestionnaires extends WebComponent {
  @property({ attribute: false })
  accessor entries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor quizAverages: Record<string, number> = {}

  @property({ attribute: false })
  accessor status = ''

  @property({ attribute: false })
  accessor statusKind: 'info' | 'error' = 'info'

  @property({ type: Boolean })
  accessor loadingCreatedQuizzes = false

  @property({ type: Boolean })
  accessor showCreateQuestionnaire = true

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private createQuestionnaire (): void {
    this.dispatchEvent(new CustomEvent('questionaire-home-create', {
      bubbles: true,
      composed: true,
      detail: { format: 'quiz' }
    }))
  }

  render () {
    return html`
      <section class="questionaire-home-my-quizzes">
        <div class="questionaire-home-my-quizzes-heading">
          <h1>My questionnaires</h1>
          <p>Questionnaires you create and manage, including quizzes and surveys.</p>
          ${this.showCreateQuestionnaire ? html`
            <solid-ui-button variant="primary" @click=${() => this.createQuestionnaire()}>
              <icon-lucide-square-pen slot="left-icon" aria-hidden="true"></icon-lucide-square-pen>
              Create Questionnaire
            </solid-ui-button>
          ` : nothing}
        </div>
        ${this.status
          ? this.statusKind === 'error'
            ? html`<solid-ui-error-state title="Unable to load questionnaires" message=${this.status}></solid-ui-error-state>`
            : html`<p class="questionaire-home-status">${this.status}</p>`
          : nothing}
        ${this.entries.length
          ? html`<questionaire-file-library
              .entries=${this.entries}
              .quizAverages=${this.quizAverages}
            ></questionaire-file-library>`
          : this.loadingCreatedQuizzes
            ? html`<p role="status" class="questionaire-home-status questionaire-home-loading">
                <solid-ui-spinner label="Loading quizzes you created"></solid-ui-spinner>
                <span>Loading quizzes you created…</span>
              </p>`
            : html`<questionaire-home-empty-state variant="library"></questionaire-home-empty-state>`}
      </section>
    `
  }
}
