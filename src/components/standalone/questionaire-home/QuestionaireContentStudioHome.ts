import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { QuestionnaireEntry } from '../../../standalone/library'

import './my-questionnaires/QuestionaireMyQuestionnaires'

@customElement('questionaire-content-studio-home')
export default class QuestionaireContentStudioHome extends WebComponent {
  @property({ attribute: false })
  accessor entries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor quizAverages: Record<string, number> = {}

  @property({ type: Boolean })
  accessor loadingCreatedQuizzes = false

  @property({ type: String })
  accessor status = ''

  @property({ type: String })
  accessor statusKind: 'info' | 'error' = 'info'

  protected createRenderRoot (): HTMLElement {
    return this
  }

  render () {
    return html`
      <questionaire-my-questionnaires
        .entries=${this.entries}
        .quizAverages=${this.quizAverages}
        .loadingCreatedQuizzes=${this.loadingCreatedQuizzes}
        .status=${this.status}
        .statusKind=${this.statusKind}
      ></questionaire-my-questionnaires>
    `
  }
}
