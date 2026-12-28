import { html } from 'lit'
import { consume } from '@lit/context'
import { state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import styles from './StarterView.styles.css'
import { questionaireContext, type QuestionaireContext } from '../../../context'
import { readQuestionValue } from '../../../service/questionAccessors'
import { renderFormattedText } from '../../shared/formatting'

@customElement('questionaire-pane-take-starter-view')
export default class QuestionairePaneTakeStarterView extends WebComponent {
  static styles = styles

  @consume({ context: questionaireContext, subscribe: true })
  accessor questionaire: QuestionaireContext = undefined as unknown as QuestionaireContext

  @state()
  private accessor metadataLoading = false

  @state()
  private accessor metadataError = ''

  private metadataSubjectUri = ''

  protected willUpdate () {
    const questionaire = this.questionaire ?? { store: null, subject: null }
    const store = questionaire.store
    const subject = questionaire.subject
    if (!store || !subject) {
      this.metadataSubjectUri = ''
      this.metadataLoading = false
      this.metadataError = ''
      return
    }

    if (subject.uri !== this.metadataSubjectUri) {
      this.metadataSubjectUri = subject.uri
      void this.loadMetadata(store, subject)
    }
  }

  private async loadMetadata (store: NonNullable<QuestionaireContext['store']>, subject: NonNullable<QuestionaireContext['subject']>) {
    this.metadataError = ''
    if (!store.fetcher) {
      return
    }

    this.metadataLoading = true
    try {
      await store.fetcher.load(subject.doc())
    } catch (error) {
      this.metadataError = error instanceof Error
        ? `Unable to load questionnaire instructions: ${error.message}`
        : `Unable to load questionnaire instructions: ${String(error)}`
    } finally {
      this.metadataLoading = false
    }
  }

  private getTitle () {
    const questionaire = this.questionaire ?? { store: null, subject: null }
    const store = questionaire.store
    const subject = questionaire.subject
    if (!store || !subject) {
      return 'Questionnaire'
    }

    return readQuestionValue(store, subject, 'title') || 'Questionnaire'
  }

  private getDescription () {
    const questionaire = this.questionaire ?? { store: null, subject: null }
    const store = questionaire.store
    const subject = questionaire.subject
    if (!store || !subject) {
      return ''
    }

    return readQuestionValue(store, subject, 'description')
  }

  private handleStart () {
    this.dispatchEvent(new CustomEvent('questionaire-question-started', {
      bubbles: true,
      composed: true
    }))
  }

  render() {
    const title = this.getTitle()
    const description = this.getDescription()

    return html`
      <section class="questionaire-pane-take-starter-view">
        <div class="questionaire-pane-take-starter-view-card">
          <p class="questionaire-pane-take-starter-view-kicker">Ready to begin</p>
          <h2>${renderFormattedText(title)}</h2>
          ${description
            ? html`<p class="questionaire-pane-take-starter-view-description">${renderFormattedText(description)}</p>`
            : html``}
          ${this.metadataError
            ? html`<p class="questionaire-pane-take-starter-view-error" role="alert">${this.metadataError}</p>`
            : ''}
          <button class="questionaire-pane-take-starter-view-start" type="button" ?disabled=${this.metadataLoading} @click=${() => this.handleStart()}>
            Start questionnaire
          </button>
        </div>
      </section>
    `
  }
}
