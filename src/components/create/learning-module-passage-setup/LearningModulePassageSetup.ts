import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import styles from './LearningModulePassageSetup.styles.css'

@customElement('questionaire-pane-create-learning-module-passage-setup')
export default class QuestionairePaneCreateLearningModulePassageSetup extends WebComponent {
  static styles = styles

  @property({ type: String })
  accessor title = ''

  @property({ type: String })
  accessor information = ''

  @property({ type: String })
  accessor heading = 'Start with your first passage'

  @property({ type: String })
  accessor submitLabel = 'Create first question set'

  private handleInput (event: Event) {
    this.dispatchEvent(new CustomEvent('questionaire-learning-passage-changed', {
      bubbles: true,
      composed: true,
      detail: { information: (event.currentTarget as HTMLTextAreaElement).value }
    }))
  }

  private handleTitleInput (event: Event) {
    this.dispatchEvent(new CustomEvent('questionaire-learning-passage-title-changed', {
      bubbles: true,
      composed: true,
      detail: { title: (event.currentTarget as HTMLInputElement).value }
    }))
  }

  private createQuestionSet () {
    this.dispatchEvent(new CustomEvent('questionaire-learning-passage-submitted', {
      bubbles: true,
      composed: true,
      detail: { title: this.title, information: this.information }
    }))
  }

  render() {
    return html`
      <section class="questionaire-pane-create-learning-module-passage-setup">
        <p class="questionaire-pane-create-learning-module-passage-setup-kicker">Learning module</p>
        <h2>${this.heading}</h2>
        <p>Enter the reading or instructions learners should complete before they see the first question set.</p>
        <input
          type="text"
          placeholder="Passage title (optional)"
          aria-label="Passage title"
          .value=${this.title}
          @input=${this.handleTitleInput}
        />
        <textarea
          rows="12"
          placeholder="Write or paste the first passage here..."
          .value=${this.information}
          @input=${this.handleInput}
        ></textarea>
        <button
          type="button"
          ?disabled=${!this.information.trim()}
          @click=${this.createQuestionSet}
        >
          ${this.submitLabel}
        </button>
      </section>
    `
  }
}
