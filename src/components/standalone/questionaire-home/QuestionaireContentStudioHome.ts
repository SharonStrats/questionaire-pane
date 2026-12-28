import { html } from 'lit'
import { customElement, WebComponent } from 'solid-ui'

@customElement('questionaire-content-studio-home')
export default class QuestionaireContentStudioHome extends WebComponent {
  protected createRenderRoot (): HTMLElement {
    return this
  }

  render () {
    return html`
      <section class="questionaire-content-studio-home" aria-labelledby="content-studio-heading">
        <span class="questionaire-home-eyebrow">Content Studio</span>
        <h1 id="content-studio-heading">Create learning content</h1>
        <p>Build questionnaires, surveys, and guided learning modules for others to use.</p>
        <button type="button" @click=${() => {
          this.dispatchEvent(new CustomEvent('questionaire-content-studio-create-questionnaire', {
            bubbles: true,
            composed: true
          }))
        }}>Create Questionnaire</button>
      </section>
    `
  }
}
