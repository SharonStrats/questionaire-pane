import { html } from 'lit'
import { property, state } from 'lit/decorators.js'
import { DialogComponent } from 'solid-ui'
import styles from './StudyPlannerPrintDialog.styles.css'

import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-footer'
import 'solid-ui/components/button'
import '~icons/lucide/download'
import '~icons/lucide/printer'
import '~icons/lucide/x'

export type StudyPlannerPrintTask = {
  text: string
  completed: boolean
}

export type StudyPlannerPrintDay = {
  date: string
  tasks: StudyPlannerPrintTask[]
}

const escapeHtml = (value: string): string => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

export default class StudyPlannerPrintDialog extends DialogComponent<void> {
  static styles = styles

  @property({ attribute: false })
  accessor days: StudyPlannerPrintDay[] = []

  @state()
  private accessor error = ''

  private formatDate (date: string): string {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    }).format(new Date(`${date}T12:00:00`))
  }

  private printableDocument (): string {
    const days = this.days.map(day => `
      <section class="day">
        <h2>${escapeHtml(this.formatDate(day.date))}</h2>
        <p class="summary">${day.tasks.filter(task => task.completed).length} of ${day.tasks.length} complete</p>
        ${day.tasks.length
          ? `<ul>${day.tasks.map(task => `
            <li>
              <span class="checkbox">${task.completed ? '&#9745;' : '&#9744;'}</span>
              <span>${escapeHtml(task.text)}</span>
            </li>
          `).join('')}</ul>`
          : '<p class="empty">Nothing planned for this day yet.</p>'}
      </section>
    `).join('')

    return `<!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>Study Planner tasks</title>
          <style>
            @page { margin: 18mm; }
            * { box-sizing: border-box; }
            body {
              margin: 0;
              color: #242236;
              font-family: Arial, sans-serif;
              line-height: 1.4;
            }
            .eyebrow {
              margin: 0;
              color: #5b3f9f;
              font-size: 14px;
              font-weight: 700;
              letter-spacing: 0.04em;
            }
            h1 {
              margin: 4px 0 20px;
              border-bottom: 2px solid #5b3f9f;
              padding-bottom: 12px;
              font-size: 30px;
            }
            .day { break-inside: avoid; margin-top: 22px; }
            .day h2 { margin: 0; font-size: 20px; }
            .summary { margin: 2px 0 8px; color: #625e73; }
            ul { margin: 0; padding: 0; list-style: none; }
            li {
              display: flex;
              gap: 8px;
              border-bottom: 1px solid #ddd9e8;
              padding: 8px 0;
            }
            .checkbox { width: 18px; flex: 0 0 18px; }
            .empty { color: #625e73; }
          </style>
        </head>
        <body>
          <p class="eyebrow">Solid Learn · Study Planner</p>
          <h1>Study tasks</h1>
          ${days}
        </body>
      </html>`
  }

  private download (): void {
    if (!URL.createObjectURL) {
      this.error = 'Downloads are not available in this browser.'
      return
    }
    const file = new Blob([this.printableDocument()], { type: 'text/html' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = 'study-planner-tasks.html'
    document.body.append(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  private print (): void {
    const frame = this.renderRoot.querySelector('iframe')
    const printWindow = frame?.contentWindow
    if (!printWindow || frame.contentDocument?.readyState !== 'complete' ||
      frame.contentDocument.title !== 'Study Planner tasks') {
      this.error = 'The printable document is not ready. Try Print again, or download the HTML file.'
      return
    }
    this.error = ''
    printWindow.print()
  }

  protected render () {
    return html`
      <solid-ui-dialog>
        <solid-ui-dialog-header slot="header">
          <div class="study-planner-print-title">
            <icon-lucide-printer aria-hidden="true"></icon-lucide-printer>
            <div>
              <h1>Print or download tasks</h1>
              <p>Preview of all ${this.days.length} selected ${this.days.length === 1 ? 'day' : 'days'}.</p>
            </div>
          </div>
          <solid-ui-button variant="ghost" aria-label="Close print preview"
            @click=${() => this.close()}>
            <icon-lucide-x slot="icon"></icon-lucide-x>
          </solid-ui-button>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          <article class="study-planner-print-preview">
            <p class="study-planner-print-eyebrow">Solid Learn · Study Planner</p>
            <h2>Study tasks</h2>
            ${this.days.map(day => html`
              <section class="study-planner-print-day">
                <h3>${this.formatDate(day.date)}</h3>
                <p class="study-planner-print-summary">
                  ${day.tasks.filter(task => task.completed).length} of ${day.tasks.length} complete
                </p>
                ${day.tasks.length
                  ? html`
                    <ul>
                      ${day.tasks.map(task => html`
                        <li class=${task.completed ? 'study-planner-print-task--complete' : ''}>
                          <span class="study-planner-print-checkbox" aria-hidden="true">${task.completed ? '☑' : '□'}</span>
                          <span>${task.text}</span>
                        </li>
                      `)}
                    </ul>
                  `
                  : html`<p class="study-planner-print-empty">Nothing planned for this day yet.</p>`}
              </section>
            `)}
          </article>
        </solid-ui-dialog-content>
        <solid-ui-dialog-footer>
          <div class="study-planner-print-footer-content">
            <p class="study-planner-print-help">Download a printable HTML file, or choose your printer or Save as PDF in the print dialog.</p>
            ${this.error ? html`<p class="study-planner-print-error" role="alert">${this.error}</p>` : ''}
            <div class="study-planner-print-actions">
              <solid-ui-button variant="secondary" @click=${() => this.download()}>
                <icon-lucide-download slot="left-icon"></icon-lucide-download>
                Download
              </solid-ui-button>
              <solid-ui-button variant="primary" @click=${() => this.print()}>
                <icon-lucide-printer slot="left-icon"></icon-lucide-printer>
                Print
              </solid-ui-button>
            </div>
          </div>
        </solid-ui-dialog-footer>
      </solid-ui-dialog>
      <iframe class="study-planner-print-frame" title="Printable study tasks" aria-hidden="true" tabindex="-1"
        .srcdoc=${this.printableDocument()}></iframe>
    `
  }
}

customElements.define('study-planner-print-dialog', StudyPlannerPrintDialog)
