import { html } from 'lit'
import { property } from 'lit/decorators.js'
import type { LiveStore, NamedNode } from 'rdflib'
import { customElement, WebComponent } from 'solid-ui'
import type { EnglishPracticeAttempt, EnglishPracticeType } from '../../service/englishPracticePersistence'
import styles from './EnglishPracticeView.styles.css'

import 'solid-ui/components/button'
import '../../components/standalone/english-practice/EnglishPractice'
import '~icons/lucide/arrow-left'

@customElement('questionaire-standalone-english-practice')
export default class EnglishPracticeView extends WebComponent {
  static styles = styles

  @property()
  accessor endpoint = ''

  @property({ attribute: false })
  accessor store: LiveStore | undefined = undefined

  @property({ attribute: false })
  accessor user: NamedNode | undefined = undefined

  @property()
  accessor workspaceUrl = ''

  @property({ attribute: false })
  accessor practiceResource: NamedNode | undefined

  @property()
  accessor initialPracticeType: EnglishPracticeType = 'paragraph'

  @property()
  accessor initialPromptId = ''

  @property()
  accessor initialPromptText = ''

  @property({ attribute: false })
  accessor initialAttempt: EnglishPracticeAttempt | undefined

  @property({ type: Boolean })
  accessor initialShowHistory = false

  @property({ type: Boolean })
  accessor initialRetake = false

  @property({ type: Boolean })
  accessor initialReview = false

  private async returnHome (): Promise<void> {
    const practice = this.renderRoot.querySelector<HTMLElement & { flushPendingSave: () => Promise<boolean> }>(
      'questionaire-english-practice'
    )
    if (practice && !(await practice.flushPendingSave())) return
    this.dispatchEvent(new CustomEvent('questionaire-standalone-home', {
      bubbles: true,
      composed: true
    }))
  }

  render () {
    return html`
      <section class="english-practice">
        <solid-ui-button class="home-button" variant="secondary" aria-label="Back to Home" @click=${this.returnHome}>
          <icon-lucide-arrow-left slot="icon" aria-hidden="true"></icon-lucide-arrow-left>
          Home
        </solid-ui-button>
        ${this.store && this.user
          ? html`
            <questionaire-english-practice
              .endpoint=${this.endpoint}
              .store=${this.store}
              .user=${this.user}
              .workspaceUrl=${this.workspaceUrl}
              .practiceResource=${this.practiceResource}
              .initialPracticeType=${this.initialPracticeType}
              .initialPromptId=${this.initialPromptId}
              .initialPromptText=${this.initialPromptText}
              .initialAttempt=${this.initialAttempt}
              .initialShowHistory=${this.initialShowHistory}
              .initialRetake=${this.initialRetake}
              .initialReview=${this.initialReview}
            ></questionaire-english-practice>
          `
          : html``}
      </section>
    `
  }
}
