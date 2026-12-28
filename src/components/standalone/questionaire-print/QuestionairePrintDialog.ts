import { html, nothing, render, type CSSResult } from 'lit'
import { property, state } from 'lit/decorators.js'
import { unsafeHTML } from 'lit/directives/unsafe-html.js'
import { DialogComponent } from 'solid-ui'
import styles from './QuestionairePrintDialog.styles.css'
import { markdownToHtml } from './markdownToHtml'
import { renderQuizWorksheet } from './QuizWorksheet'
import worksheetStyles from './QuizWorksheet.styles.css'
import type { QuizWorksheet } from '../../../standalone/quizWorksheet'

import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-footer'
import 'solid-ui/components/button'
import 'solid-ui/components/spinner'
import '~icons/lucide/download'
import '~icons/lucide/printer'
import '~icons/lucide/x'

const escapeHtml = (value: string): string => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const fileName = (title: string): string =>
  `${title.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'document'}.html`

export default class QuestionairePrintDialog extends DialogComponent<void> {
  static styles = [styles, worksheetStyles]

  @property()
  accessor heading = ''

  @property()
  accessor eyebrow = 'Solid Learn'

  @property()
  accessor content = ''

  @property()
  accessor format: 'markdown' | 'text' = 'text'

  @property({ attribute: false })
  accessor loadContent: (() => Promise<string>) | undefined

  @property({ attribute: false })
  accessor loadWorksheet: (() => Promise<QuizWorksheet>) | undefined

  @state()
  private accessor worksheet: QuizWorksheet | undefined

  @state()
  private accessor includeAnswerKey = false

  @state()
  private accessor loading = false

  @state()
  private accessor error = ''

  connectedCallback (): void {
    super.connectedCallback()
    const { loadContent, loadWorksheet } = this
    if (loadWorksheet) {
      void this.fetchContent(async () => { this.worksheet = await loadWorksheet() })
    } else if (loadContent) {
      void this.fetchContent(async () => { this.content = await loadContent() })
    }
  }

  private async fetchContent (load: () => Promise<void>): Promise<void> {
    this.loading = true
    this.error = ''
    try {
      await load()
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to load this resource for printing.'
    } finally {
      this.loading = false
    }
  }

  private withoutDuplicateTitle (): string {
    const match = /^\s*#\s+(.+?)\s*(?:\r?\n|$)/.exec(this.content)
    return match && match[1].trim().toLowerCase() === this.heading.trim().toLowerCase()
      ? this.content.slice(match[0].length)
      : this.content
  }

  private bodyHtml (): string {
    return this.format === 'markdown'
      ? markdownToHtml(this.withoutDuplicateTitle())
      : `<pre>${escapeHtml(this.content)}</pre>`
  }

  private printableDocument (): string {
    if (this.worksheet) {
      const page = document.createElement('div')
      render(renderQuizWorksheet(this.heading, this.worksheet, this.includeAnswerKey), page)
      return `<!doctype html><html lang="en"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${escapeHtml(this.heading)}</title>
        <style>
          @page {
            margin: 18mm;
            @bottom-right {
              content: "Page " counter(page) " of " counter(pages);
              font: 0.75rem Arial, sans-serif;
            }
          }
          @media screen { body { margin: 24px; } }
          ${(worksheetStyles as CSSResult).cssText.replace(':host', 'body')}
        </style></head><body>${page.innerHTML}</body></html>`
    }
    return `<!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>${escapeHtml(this.heading)}</title>
          <style>
            @page { margin: 18mm; }
            body { margin: 0; color: #242236; font-family: Arial, sans-serif; line-height: 1.6; }
            .eyebrow { margin: 0; color: #5b3f9f; font-size: 14px; font-weight: 700; letter-spacing: 0.04em; }
            h1 { margin: 4px 0 20px; border-bottom: 2px solid #5b3f9f; padding-bottom: 12px; font-size: 30px; }
            h2 { font-size: 22px; } h3 { font-size: 18px; } h4, h5, h6 { font-size: 16px; }
            h2, h3, h4, h5, h6 { margin: 20px 0 8px; break-after: avoid; }
            p, ul, ol, blockquote { margin: 0 0 12px; }
            li { margin-bottom: 4px; }
            blockquote { border-left: 3px solid #ddd9e8; padding-left: 12px; color: #625e73; }
            pre { margin: 0 0 12px; font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
            code { font-family: monospace; }
          </style>
        </head>
        <body>
          <p class="eyebrow">${escapeHtml(this.eyebrow)}</p>
          <h1>${escapeHtml(this.heading)}</h1>
          ${this.bodyHtml()}
        </body>
      </html>`
  }

  private download (): void {
    if (!URL.createObjectURL) {
      this.error = 'Downloads are not available in this browser.'
      return
    }
    const url = URL.createObjectURL(new Blob([this.printableDocument()], { type: 'text/html' }))
    const link = document.createElement('a')
    link.href = url
    link.download = fileName(this.heading)
    document.body.append(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  private print (): void {
    const frame = this.renderRoot.querySelector('iframe')
    const printWindow = frame?.contentWindow
    const document = frame?.contentDocument
    if (this.loading || !printWindow || document?.readyState !== 'complete' ||
      document.title !== this.heading || (this.worksheet &&
        document.querySelector('.worksheet')?.getAttribute('data-answer-key') !== String(this.includeAnswerKey))) {
      this.error = 'The printable document is not ready. Try Print again, or download the HTML file.'
      return
    }
    this.error = ''
    printWindow.focus()
    printWindow.print()
  }

  protected render () {
    const unavailable = this.loading || (this.loadWorksheet ? !this.worksheet : !!this.error && !this.content)
    return html`
      <solid-ui-dialog>
        <solid-ui-dialog-header slot="header">
          <div class="questionaire-print-title">
            <icon-lucide-printer aria-hidden="true"></icon-lucide-printer>
            <div>
              <h1>Print or download</h1>
              <p>Preview of ${this.heading}.</p>
            </div>
          </div>
          <solid-ui-button variant="ghost" aria-label="Close print preview" @click=${() => this.close()}>
            <icon-lucide-x slot="icon"></icon-lucide-x>
          </solid-ui-button>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          ${this.worksheet ? html`
            <div class="questionaire-print-preview questionaire-print-worksheet">
              ${renderQuizWorksheet(this.heading, this.worksheet, this.includeAnswerKey)}
            </div>
          ` : html`<article class="questionaire-print-preview">
            <p class="questionaire-print-eyebrow">${this.eyebrow}</p>
            <h2>${this.heading}</h2>
            ${this.loading
              ? html`<div class="questionaire-print-loading" role="status">
                  <solid-ui-spinner label=${this.loadWorksheet ? 'Loading quiz' : 'Loading document'}></solid-ui-spinner>
                  ${this.loadWorksheet ? 'Loading quiz…' : 'Loading document…'}
                </div>`
              : html`<div class="questionaire-print-body">${unsafeHTML(this.bodyHtml())}</div>`}
          </article>`}
        </solid-ui-dialog-content>
        <solid-ui-dialog-footer>
          <div class="questionaire-print-footer-content">
            <p class="questionaire-print-help">Download a printable HTML file, or choose your printer or Save as PDF in the print dialog.</p>
            ${this.error ? html`<p class="questionaire-print-error" role="alert">${this.error}</p>` : ''}
            <div class="questionaire-print-actions">
              ${this.worksheet ? html`<label class="questionaire-print-key">
                <input type="checkbox" .checked=${this.includeAnswerKey}
                  @change=${(event: Event) => { this.includeAnswerKey = (event.currentTarget as HTMLInputElement).checked }}>
                Include answer key
              </label>` : nothing}
              <solid-ui-button variant="secondary" ?disabled=${unavailable} @click=${() => this.download()}>
                <icon-lucide-download slot="left-icon"></icon-lucide-download>
                Download
              </solid-ui-button>
              <solid-ui-button variant="primary" ?disabled=${unavailable} @click=${() => this.print()}>
                <icon-lucide-printer slot="left-icon"></icon-lucide-printer>
                Print
              </solid-ui-button>
            </div>
          </div>
        </solid-ui-dialog-footer>
      </solid-ui-dialog>
      ${unavailable ? nothing : html`
        <iframe class="questionaire-print-frame" title="Printable document" aria-hidden="true" tabindex="-1"
          .srcdoc=${this.printableDocument()}></iframe>
      `}
    `
  }
}

if (!customElements.get('questionaire-print-dialog')) {
  customElements.define('questionaire-print-dialog', QuestionairePrintDialog)
}
