import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { QuestionnaireEntry } from '../../../../standalone/library'

import '../QuestionaireTakeSection'
import 'solid-ui/components/button'
import 'solid-ui/components/spinner'
import 'solid-ui/components/error-state'
import '~icons/lucide/share-2'
import '~icons/lucide/square-pen'

@customElement('questionaire-my-quizzes')
export default class QuestionaireMyQuizzes extends WebComponent {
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

  @property({ type: Boolean })
  accessor publishedAccessReady = true

  @property({ type: Boolean })
  accessor loadingCreatedQuizzes = false

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchHomeAction (name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }))
  }

  render () {
    return html`
      <section class="questionaire-home-my-quizzes">
        <div class="questionaire-home-my-quizzes-heading">
          <span class="questionaire-home-kicker">Your learning space</span>
          <h1>My quizzes</h1>
          <p>Quizzes shared with you and ready for learning.</p>
          <solid-ui-button variant="primary"
            @click=${() => this.dispatchHomeAction('questionaire-home-create', { format: 'quiz' })}>
            <icon-lucide-square-pen slot="left-icon" aria-hidden="true"></icon-lucide-square-pen>
            Create Quiz
          </solid-ui-button>
          ${this.publishedEntries.length ? html`
            <solid-ui-button class="questionaire-home-manage-access" variant="primary"
              ?disabled=${!this.publishedAccessReady}
              @click=${() => this.dispatchHomeAction('questionaire-home-manage-access')}>
              <icon-lucide-share-2 slot="left-icon" aria-hidden="true"></icon-lucide-share-2>
              Grant Quiz Access
            </solid-ui-button>
            ${!this.publishedAccessReady ? html`<p role="status">Checking published quizzes...</p>` : nothing}
          ` : nothing}
        </div>
        ${this.status
          ? this.statusKind === 'error'
            ? html`<solid-ui-error-state title="Unable to load quizzes" message=${this.status}></solid-ui-error-state>`
            : html`<p class="questionaire-home-status">${this.status}</p>`
          : nothing}
        ${this.loadingCreatedQuizzes ? html`<p role="status" class="questionaire-home-status questionaire-home-loading">
          <solid-ui-spinner label="Loading quizzes you created"></solid-ui-spinner>
          <span>Loading quizzes you created…</span>
        </p>` : nothing}
        <questionaire-take-section
          .entries=${this.entries}
          .publishedEntries=${this.publishedEntries}
          .quizAverages=${this.quizAverages}
          .liveGameEndpoint=${this.liveGameEndpoint}
          .showTrackerAction=${true}
          .showAll=${true}
        ></questionaire-take-section>
      </section>
    `
  }
}
