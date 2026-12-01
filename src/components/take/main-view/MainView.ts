import { html } from 'lit'
import { consume } from '@lit/context'
import { state } from 'lit/decorators.js'
import { customElement, showDialog, WebComponent } from 'solid-ui'
import { literal, sym } from 'rdflib'
import styles from './MainView.styles.css'
import { questionaireContext, type QuestionaireContext } from '../../../context'
import '../starter-view/StarterView'
import '../area-view/AreaView'
import { readQuestionnaireReferences } from '../../../service/questionnaireReferences'
import { questionairePredicates } from '../../../service/predicates'
import QuestionnaireReferenceDialog from './QuestionnaireReferenceDialog'
import 'solid-ui/components/button'
import '~icons/lucide/book-open'

@customElement('questionaire-pane-take-main-view')
export default class QuestionairePaneTakeMainView extends WebComponent {
  static styles = styles

  @consume({ context: questionaireContext, subscribe: true })
  accessor questionaire: QuestionaireContext = undefined as unknown as QuestionaireContext

  @state()
  private accessor started = false

  private referenceDialog: QuestionnaireReferenceDialog | null = null

  private handleStart () {
    this.started = true
  }

  render() {
    const questionaire = this.questionaire ?? { store: null, subject: null }
    const store = questionaire.store
    const subject = questionaire.subject

    if (!store || !subject) {
      return html``
    }

    const informationResource = store.holds(subject, questionairePredicates.questionnaire.status, literal('Published'), subject.doc())
      ? subject
      : sym(`${subject.doc().uri.replace(/index\.ttl$/, '')}draft.ttl`)
    const references = readQuestionnaireReferences(store, informationResource)
    return html`
      <div class="questionaire-pane-take-main-view">
        ${references.length ? html`
          <div class="reference-actions">
            <solid-ui-button variant="secondary" @click=${() => {
              if (this.referenceDialog) return
              this.referenceDialog = showDialog(QuestionnaireReferenceDialog, {
                props: { store, references },
                onClose: () => { this.referenceDialog = null }
              })
            }}>
              <icon-lucide-book-open slot="icon" aria-hidden="true"></icon-lucide-book-open>
              References (${references.length})
            </solid-ui-button>
          </div>
        ` : ''}
        ${this.started
          ? html`
              <questionaire-pane-take-question-area-view></questionaire-pane-take-question-area-view>
            `
          : html`
              <questionaire-pane-take-starter-view
                @questionaire-question-started=${() => this.handleStart()}
              ></questionaire-pane-take-starter-view>
            `}
      </div>
    `
  }
}
