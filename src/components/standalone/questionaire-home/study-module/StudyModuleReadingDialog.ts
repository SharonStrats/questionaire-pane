import { html } from 'lit'
import { property, state } from 'lit/decorators.js'
import { unsafeHTML } from 'lit/directives/unsafe-html.js'
import { DialogComponent } from 'solid-ui'
import { markdownToHtml } from '../../questionaire-print/markdownToHtml'
import styles from './StudyModuleReadingDialog.styles.css'

import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-footer'
import 'solid-ui/components/button'
import 'solid-ui/components/spinner'
import '~icons/lucide/x'

export default class StudyModuleReadingDialog extends DialogComponent<void> {
  static styles = styles

  @property() accessor heading = ''
  @property() accessor source = ''
  @property() accessor previewError = ''
  @property({ type: Boolean }) accessor loading = false
  @property({ attribute: false }) accessor reading: { text: string, markdown: boolean } | undefined
  @property({ attribute: false }) accessor onOpenSource: (() => void) | undefined
  @property({ attribute: false }) accessor onMarkRead: (() => Promise<void>) | undefined
  @property({ attribute: false }) accessor onNextTask: (() => Promise<void>) | undefined

  @property({ type: Boolean }) accessor markedRead = false

  @state()
  private accessor actionError = ''

  @state()
  private accessor markingRead = false

  @state()
  private accessor openingNext = false

  private async markRead (): Promise<void> {
    if (!this.onMarkRead || this.markedRead || this.markingRead) return
    this.markingRead = true
    this.actionError = ''
    try {
      await this.onMarkRead()
      this.markedRead = true
    } catch (error) {
      this.actionError = error instanceof Error ? error.message : 'Unable to mark this reading as complete.'
    } finally {
      this.markingRead = false
    }
  }

  private async nextTask (): Promise<void> {
    if (!this.onNextTask || this.loading || !this.markedRead || this.openingNext) return
    this.actionError = ''
    this.openingNext = true
    try {
      await this.onNextTask()
      this.close()
    } catch (error) {
      this.actionError = error instanceof Error ? error.message : 'Unable to open the next task.'
    } finally {
      this.openingNext = false
    }
  }

  protected render () {
    return html`
      <solid-ui-dialog>
        <solid-ui-dialog-header slot="header">
          <h1>${this.heading}</h1>
          <solid-ui-button variant="ghost" aria-label="Close reading" @click=${() => this.close()}>
            <icon-lucide-x slot="icon" aria-hidden="true"></icon-lucide-x>
          </solid-ui-button>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          ${this.previewError ? html`<p role="alert">${this.previewError}</p>` : ''}
          ${this.loading
            ? html`<div class="reading-loading" role="status">
                <solid-ui-spinner label="Loading reading"></solid-ui-spinner>
                <span>Loading reading…</span>
              </div>`
            : !this.reading
            ? html`<p>This resource can’t be previewed here. Use the original link to open it.</p>`
            : this.reading.markdown
              ? html`<article>${unsafeHTML(markdownToHtml(this.reading.text))}</article>`
              : html`<p class="reading-text">${this.reading.text}</p>`}
        </solid-ui-dialog-content>
        <solid-ui-dialog-footer>
          <div class="reading-actions">
            <solid-ui-button variant="secondary" ?disabled=${this.loading} @click=${this.onOpenSource}>
              Open original
            </solid-ui-button>
            ${this.onMarkRead ? html`
              <solid-ui-button ?disabled=${this.loading || this.markedRead || this.markingRead}
                @click=${this.markRead}>
                ${this.markedRead ? 'Marked as read' : this.markingRead ? 'Saving…' : 'Mark as read'}
              </solid-ui-button>
            ` : ''}
            ${this.onNextTask ? html`
              <solid-ui-button ?disabled=${this.loading || !this.markedRead || this.openingNext} ?loading=${this.openingNext} @click=${this.nextTask}>
                Next task
              </solid-ui-button>
            ` : ''}
          </div>
          ${this.actionError ? html`<p class="reading-action-error" role="alert">${this.actionError}</p>` : ''}
        </solid-ui-dialog-footer>
      </solid-ui-dialog>
    `
  }
}

if (!customElements.get('questionaire-study-module-reading-dialog')) {
  customElements.define('questionaire-study-module-reading-dialog', StudyModuleReadingDialog)
}
