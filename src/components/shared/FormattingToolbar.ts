import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import 'solid-ui/components/button'
import styles from './FormattingToolbar.styles.css'
import { applyTextFormat, type TextFormat } from './formatting'
import FormattedTextEditor from './FormattedTextEditor'

@customElement('questionaire-pane-formatting-toolbar')
export default class FormattingToolbar extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor formats: TextFormat[] = ['bold', 'italic', 'bullet', 'subscript', 'superscript']

  private format (format: TextFormat) {
    const editor = this.editor
    if (editor) {
      editor.toggleFormat(format)
      this.requestUpdate()
      return
    }
    const target = this.parentElement?.querySelector<HTMLTextAreaElement>('textarea, input')
    if (!target || target.selectionStart === target.selectionEnd) return
    const result = applyTextFormat(target.value, target.selectionStart, target.selectionEnd, format)
    target.value = result.value
    target.focus()
    target.setSelectionRange(result.start, result.end)
    target.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'formatText' }))
  }

  render () {
    return html`
      <div class="questionaire-pane-formatting-toolbar" role="toolbar" aria-label="Text formatting">
        <span class="questionaire-pane-formatting-toolbar-label">Format selection:</span>
        ${this.formats.includes('bold') ? html`<solid-ui-button class="format-button" variant="ghost" aria-label="Bold" title="Bold" @mousedown=${(event: MouseEvent) => event.preventDefault()} @click=${() => this.format('bold')}><strong>B</strong></solid-ui-button>` : nothing}
        ${this.formats.includes('italic') ? html`<solid-ui-button class="format-button" variant="ghost" aria-label="Italic" title="Italic" @mousedown=${(event: MouseEvent) => event.preventDefault()} @click=${() => this.format('italic')}><em>I</em></solid-ui-button>` : nothing}
        ${this.formats.includes('bullet') ? html`<solid-ui-button class="format-button" variant="ghost" aria-label="Bullet list" title="Bullet list" @mousedown=${(event: MouseEvent) => event.preventDefault()} @click=${() => this.format('bullet')}>•</solid-ui-button>` : nothing}
        ${this.formats.includes('subscript') ? html`<solid-ui-button class="format-button" variant="ghost" aria-label="Subscript" title="Subscript" aria-pressed=${this.editor?.isFormatActive?.('subscript') ?? false} @mousedown=${(event: MouseEvent) => event.preventDefault()} @click=${() => this.format('subscript')}>x<sub>2</sub></solid-ui-button>` : nothing}
        ${this.formats.includes('superscript') ? html`<solid-ui-button class="format-button" variant="ghost" aria-label="Superscript" title="Superscript" aria-pressed=${this.editor?.isFormatActive?.('superscript') ?? false} @mousedown=${(event: MouseEvent) => event.preventDefault()} @click=${() => this.format('superscript')}>x<sup>2</sup></solid-ui-button>` : nothing}
      </div>
    `
  }

  private get editor () {
    let container = this.parentElement
    while (container) {
      const editor = container.querySelector<FormattedTextEditor>('questionaire-pane-formatted-text-editor')
      if (editor) return editor
      container = container.parentElement
    }
    return null
  }
}
