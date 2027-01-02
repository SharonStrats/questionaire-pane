import { html, LitElement } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { showDialog } from 'solid-ui'
import QuestionairePrintDialog from '../questionaire-print/QuestionairePrintDialog'
import { mathWorksheetMarkdown, type MathWorksheetData } from './MathWorksheet'
import styles from './MathPrintControls.styles.css'
import 'solid-ui/components/button'
import 'solid-ui/components/input'

@customElement('questionaire-math-print-controls')
export default class MathPrintControls extends LitElement {
  static styles = styles
  @property({ attribute: false }) accessor buildWorksheet: (() => MathWorksheetData) | undefined
  @property({ type: Number }) accessor maximum = 30
  @property({ type: Number }) accessor defaultCount = 10

  private print (): void {
    if (!this.buildWorksheet) return
    const data = this.buildWorksheet()
    const count = Math.max(1, Math.min(this.maximum, Number(this.renderRoot.querySelector<HTMLInputElement>('input')?.value) || this.defaultCount))
    const questions = data.questions.slice(0, count)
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
        <h2 id="math-print-heading">Printable worksheet</h2>
        <p>Choose how many questions to print, then print or download the worksheet.</p>
        <label>
          Number of questions
          <input type="number" min="1" max=${this.maximum} .value=${String(this.defaultCount)}>
        </label>
        <solid-ui-button variant="primary" @click=${this.print}>Print worksheet</solid-ui-button>
      </section>
    `
  }
}
