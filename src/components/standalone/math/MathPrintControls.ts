import { html, LitElement } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { showDialog } from 'solid-ui'
import QuestionairePrintDialog from '../questionaire-print/QuestionairePrintDialog'
import { mathWorksheetMarkdown, type MathWorksheetData } from './MathWorksheet'
import styles from './MathPrintControls.styles.css'
import 'solid-ui/components/button'
import '~icons/lucide/printer'

@customElement('questionaire-math-print-controls')
export default class MathPrintControls extends LitElement {
  static styles = styles
  @property({ attribute: false }) accessor buildWorksheet: ((count: number) => MathWorksheetData) | undefined
  @property({ type: Number }) accessor maximum = 50
  @property({ type: Number }) accessor defaultCount = 10

  private preview (): void {
    if (!this.buildWorksheet) return
    const count = Number(this.renderRoot.querySelector<HTMLSelectElement>('select')?.value) || this.defaultCount
    const data = this.buildWorksheet(count)
    const questions = data.questions.slice(0, Math.min(this.maximum, count))
    if (!questions.length) return
    showDialog<QuestionairePrintDialog>(QuestionairePrintDialog, {
      props: {
        heading: data.title,
        eyebrow: 'Math Practice',
        format: 'markdown',
        content: mathWorksheetMarkdown({ ...data, questions })
      }
    })
  }

  render () {
    return html`
      <section aria-labelledby="math-print-heading">
        <h2 id="math-print-heading"><icon-lucide-printer aria-hidden="true"></icon-lucide-printer>Make a worksheet</h2>
        <label>
          Number of questions
          <select aria-label="Number of questions" .value=${String(this.defaultCount)}>
            ${Array.from({ length: (this.maximum - 10) / 5 + 1 }, (_value, index) => {
              const count = 10 + index * 5
              return html`<option value=${count}>${count} questions</option>`
            })}
          </select>
        </label>
        <solid-ui-button variant="primary" @click=${this.preview}>
          <icon-lucide-printer slot="icon" aria-hidden="true"></icon-lucide-printer>
          Preview worksheet
        </solid-ui-button>
      </section>
    `
  }
}
