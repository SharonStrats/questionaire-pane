import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import styles from './FormattedTextEditor.styles.css?raw'
import { applyTextFormat, type TextFormat } from './formatting'

function escapeHtml (value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function valueToHtml (value: string) {
  const formatInline = (line: string) => {
    let result = escapeHtml(line)
    result = result.replace(/\*\*(.+?)\*\*/gs, '<strong>$1</strong>')
    return result.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/gs, '<em>$1</em>')
  }
  let result = ''
  let cursor = 0
  const pattern = /\[\[(sub|sup):(.*?)\]\]/gs
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0
    result += formatInline(value.slice(cursor, index)).replace(/\n/g, '<br>')
    const tag = match[1] === 'sub' ? 'sub' : 'sup'
    result += `<${tag}>${escapeHtml(match[2] ?? '')}</${tag}>`
    cursor = index + match[0].length
  }
  result += formatInline(value.slice(cursor))
  const lines = result.split('\n')
  const rendered: string[] = []
  let bullets: string[] = []
  const flushBullets = () => {
    if (bullets.length > 0) {
      rendered.push(`<ul>${bullets.map(line => `<li>${line.slice(2)}</li>`).join('')}</ul>`)
      bullets = []
    }
  }
  lines.forEach(line => {
    if (line.startsWith('- ')) {
      bullets.push(line)
    } else {
      flushBullets()
      rendered.push(line)
    }
  })
  flushBullets()
  return rendered.join('<br>')
}

function htmlToValue (root: Node): string {
  let result = ''
  for (const node of Array.from(root.childNodes)) {
    const isBlockElement = node.nodeType === Node.ELEMENT_NODE &&
      /^(DIV|P|LI)$/.test((node as Element).tagName)
    if (isBlockElement && result && !result.endsWith('\n')) {
      result += '\n'
    }
    if (node.nodeType === Node.TEXT_NODE) {
      result += node.textContent ?? ''
    } else if (node.nodeName === 'STRONG' || node.nodeName === 'B') {
      result += `**${htmlToValue(node)}**`
    } else if (node.nodeName === 'EM' || node.nodeName === 'I') {
      result += `*${htmlToValue(node)}*`
    } else if (node.nodeName === 'LI') {
      result += `- ${htmlToValue(node)}`
    } else if (node.nodeName === 'BR') {
      result += '\n'
    } else if (node.nodeName === 'SUB' || node.nodeName === 'SUP') {
      const tag = node.nodeName === 'SUB' ? 'sub' : 'sup'
      result += `[[${tag}:${htmlToValue(node)}]]`
    } else {
      result += htmlToValue(node)
    }
  }
  return result
}

function valueToDisplayOffset (value: string, valueOffset: number) {
  let displayOffset = 0
  let cursor = 0
  const pattern = /\[\[(sub|sup):([\s\S]*?)\]\]/g
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0
    if (valueOffset <= index) return displayOffset + Math.max(0, valueOffset - cursor)
    displayOffset += index - cursor
    const content = match[2] ?? ''
    const contentStart = index + 6
    if (valueOffset <= contentStart + content.length) {
      return displayOffset + Math.max(0, valueOffset - contentStart)
    }
    displayOffset += content.length
    cursor = index + match[0].length
  }
  return displayOffset + Math.max(0, valueOffset - cursor)
}

function displayToValueOffset (value: string, displayOffset: number) {
  let visibleOffset = 0
  let cursor = 0
  const pattern = /\[\[(sub|sup):([\s\S]*?)\]\]/g
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0
    const plainLength = index - cursor
    if (displayOffset < visibleOffset + plainLength) {
      return cursor + Math.max(0, displayOffset - visibleOffset)
    }
    visibleOffset += plainLength
    const content = match[2] ?? ''
    const contentStart = index + 6
    if (displayOffset <= visibleOffset + content.length) {
      return contentStart + Math.max(0, displayOffset - visibleOffset)
    }
    visibleOffset += content.length
    cursor = index + match[0].length
  }
  return cursor + Math.max(0, displayOffset - visibleOffset)
}

function textOffset (root: Node, target: Node, targetOffset: number) {
  const document = root.ownerDocument
  if (!document) return 0
  const range = document.createRange()
  range.setStart(root, 0)
  range.setEnd(target, targetOffset)
  return range.toString().length
}

function textNodeAtOffset (root: Node, targetOffset: number) {
  const walker = root.ownerDocument?.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  if (!walker) return null
  let offset = 0
  let node: Text | null
  while ((node = walker.nextNode() as Text | null)) {
    if (targetOffset <= offset + node.data.length) {
      return { node, offset: targetOffset - offset }
    }
    offset += node.data.length
  }
  return null
}

@customElement('questionaire-pane-formatted-text-editor')
export default class FormattedTextEditor extends WebComponent {
  @property({ type: String })
  accessor value = ''

  @property({ type: String })
  accessor placeholder = ''

  @property({ type: Boolean, attribute: 'single-line' })
  accessor singleLine = false

  @property({ type: Boolean })
  accessor disabled = false

  private activeFormat: TextFormat | null = null
  private savedSelection: Range | null = null

  createRenderRoot () {
    return this
  }

  connectedCallback () {
    super.connectedCallback()
    this.ownerDocument.addEventListener('selectionchange', this.rememberSelection)
  }

  disconnectedCallback () {
    this.ownerDocument.removeEventListener('selectionchange', this.rememberSelection)
    super.disconnectedCallback()
  }

  private get editable () {
    return this.querySelector<HTMLElement>('[contenteditable="true"]')
  }

  private get selection () {
    const root = this.getRootNode()
    if (root instanceof ShadowRoot) {
      const shadow = root as ShadowRoot & { getSelection?: () => Selection | null }
      if (shadow.getSelection) return shadow.getSelection()
    }
    return this.ownerDocument.getSelection()
  }

  private rememberSelection = () => {
    const editable = this.editable
    const selection = this.selection
    if (!editable || !selection || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    if (editable.contains(range.commonAncestorContainer)) {
      this.savedSelection = range.cloneRange()
    }
  }

  private handleInput (event?: Event) {
    if (this.disabled) return
    const editable = this.editable
    if (!editable) return
    this.value = htmlToValue(editable)
    this.dispatchEvent(new CustomEvent('questionaire-formatted-text-input', {
      bubbles: true,
      composed: true,
      detail: { value: this.value }
    }))
    if (!event) this.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }))
  }

  private handleBeforeInput (event: InputEvent) {
    if (this.disabled) {
      event.preventDefault()
      return
    }
    if (event.inputType !== 'insertText' || !event.data) return
    if (this.activeFormat !== null || this.caretTouchesFormatting()) {
      event.preventDefault()
      this.insertTextAtSelection(event.data, this.activeFormat)
    }
  }

  private caretTouchesFormatting () {
    const selection = this.selection
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null
    if (!range || !this.editable?.contains(range.commonAncestorContainer)) return false
    if (this.formattedAncestor(range.startContainer)) return true
    const previous = this.nodeBeforeCaret(range)
    return previous instanceof Element && /^(SUB|SUP)$/.test(previous.tagName)
  }

  private handleKeyDown (event: KeyboardEvent) {
    if (this.disabled) return
    if (this.singleLine && event.key === 'Enter') {
      event.preventDefault()
    }
  }

  protected updated (changedProperties: Map<PropertyKey, unknown>) {
    if (!changedProperties.has('value')) return
    const editable = this.editable
    if (!editable || htmlToValue(editable) === this.value) return
    editable.innerHTML = valueToHtml(this.value)
  }

  formatSelection (format: TextFormat) {
    const editable = this.editable
    const selection = this.selection
    if (!editable || !selection) return
    const currentRange = selection.rangeCount ? selection.getRangeAt(0) : null
    const range = currentRange && editable.contains(currentRange.commonAncestorContainer)
      ? currentRange
      : this.savedSelection
    if (!range || range.collapsed || !editable.contains(range.commonAncestorContainer)) return
    const displayStart = textOffset(editable, range.startContainer, range.startOffset)
    const displayEnd = textOffset(editable, range.endContainer, range.endOffset)
    const start = displayToValueOffset(this.value, displayStart)
    const end = displayToValueOffset(this.value, displayEnd)
    const result = applyTextFormat(this.value, start, end, format)
    this.value = result.value
    this.requestUpdate()
    void this.updateComplete.then(() => {
      const nextEditable = this.editable
      if (!nextEditable) return
      nextEditable.focus()
      const range = nextEditable.ownerDocument.createRange()
      const startPoint = textNodeAtOffset(nextEditable, valueToDisplayOffset(this.value, result.start))
      const endPoint = textNodeAtOffset(nextEditable, valueToDisplayOffset(this.value, result.end))
      if (startPoint && endPoint) {
        range.setStart(startPoint.node, startPoint.offset)
        range.setEnd(endPoint.node, endPoint.offset)
        selection.removeAllRanges()
        selection.addRange(range)
        this.savedSelection = range.cloneRange()
      }
      this.dispatchEvent(new CustomEvent('questionaire-formatted-text-input', {
        bubbles: true,
        composed: true,
        detail: { value: this.value }
      }))
      this.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }))
    })
  }

  toggleFormat (format: TextFormat) {
    const editable = this.editable
    const selection = this.selection
    const currentRange = selection?.rangeCount ? selection.getRangeAt(0) : null
    const range = editable && currentRange && editable.contains(currentRange.commonAncestorContainer)
      ? currentRange
      : this.savedSelection
    if (editable && range && !range.collapsed && editable.contains(range.commonAncestorContainer)) {
      this.formatSelection(format)
      this.activeFormat = null
      return
    }
    const disablingFormat = this.activeFormat === format
    this.activeFormat = disablingFormat ? null : format
    if (disablingFormat && editable && currentRange?.collapsed) {
      const formattedParent = currentRange.startContainer.parentElement?.closest(format === 'subscript' ? 'sub' : 'sup')
      if (formattedParent && editable.contains(formattedParent)) {
        const nextRange = editable.ownerDocument.createRange()
        nextRange.setStartAfter(formattedParent)
        nextRange.collapse(true)
        selection?.removeAllRanges()
        selection?.addRange(nextRange)
        this.savedSelection = nextRange.cloneRange()
      }
    }
    editable?.focus()
    this.dispatchEvent(new CustomEvent('questionaire-format-changed', {
      bubbles: true,
      composed: true,
      detail: { format: this.activeFormat }
    }))
  }

  isFormatActive (format: TextFormat) {
    return this.activeFormat === format
  }

  insertTextAtSelection (text: string, format: TextFormat | null = null) {
    const editable = this.editable
    const selection = this.selection
    if (!editable || !selection) return

    let range: Range
    if (selection.rangeCount > 0 && editable.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      range = selection.getRangeAt(0)
    } else if (this.savedSelection && editable.contains(this.savedSelection.commonAncestorContainer)) {
      range = this.savedSelection.cloneRange()
    } else {
      range = editable.ownerDocument.createRange()
      range.selectNodeContents(editable)
      range.collapse(false)
    }

    range.deleteContents()
    const tag = format === null ? null : format === 'subscript' ? 'SUB' : 'SUP'
    const formattedAncestor = this.formattedAncestor(range.startContainer)

    if (formattedAncestor && formattedAncestor.tagName !== tag) {
      // Leave the current sub/sup so text is typed in the requested format.
      const after = editable.ownerDocument.createRange()
      after.setStart(range.startContainer, range.startOffset)
      after.setEndAfter(formattedAncestor)
      const trailing = after.extractContents()
      range.setStartAfter(formattedAncestor)
      range.collapse(true)
      if (trailing.textContent) range.insertNode(trailing)
      range.setStartAfter(formattedAncestor)
      range.collapse(true)
    }

    const insideTarget = formattedAncestor && formattedAncestor.tagName === tag
    const previous = insideTarget ? null : this.nodeBeforeCaret(range)
    let textNode: Text
    let offset: number
    if (insideTarget && range.startContainer.nodeType === Node.TEXT_NODE) {
      textNode = range.startContainer as Text
      offset = range.startOffset
      textNode.insertData(offset, text)
    } else if (!tag && !formattedAncestor && range.startContainer.nodeType === Node.TEXT_NODE) {
      textNode = range.startContainer as Text
      offset = range.startOffset
      textNode.insertData(offset, text)
    } else if (tag && previous instanceof HTMLElement && previous.tagName === tag && previous.lastChild?.nodeType === Node.TEXT_NODE) {
      textNode = previous.lastChild as Text
      offset = textNode.length
      textNode.appendData(text)
    } else if (!tag && previous?.nodeType === Node.TEXT_NODE) {
      textNode = previous as Text
      offset = textNode.length
      textNode.appendData(text)
    } else {
      textNode = editable.ownerDocument.createTextNode(text)
      offset = 0
      if (tag && !insideTarget) {
        const element = editable.ownerDocument.createElement(tag.toLowerCase())
        element.append(textNode)
        range.insertNode(element)
      } else {
        range.insertNode(textNode)
      }
    }

    range.setStart(textNode, offset + text.length)
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)
    this.savedSelection = range.cloneRange()
    this.handleInput()
  }

  private formattedAncestor (node: Node) {
    const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement
    const formatted = element?.closest('sub, sup')
    return formatted && this.editable?.contains(formatted) ? formatted : null
  }

  private nodeBeforeCaret (range: Range): Node | null {
    const { startContainer, startOffset } = range
    if (startContainer.nodeType === Node.TEXT_NODE) {
      return startOffset === (startContainer as Text).length ? startContainer : null
    }
    return startContainer.childNodes[startOffset - 1] ?? null
  }

  render () {
    return html`
      <!-- Light-DOM rendering does not adopt Lit's static styles. -->
      <style>${styles}</style>
      <div
        contenteditable=${this.disabled ? 'false' : 'true'}
        aria-disabled=${String(this.disabled)}
        role="textbox"
        aria-multiline=${String(!this.singleLine)}
        data-placeholder=${this.placeholder}
        class=${this.singleLine ? 'single-line' : 'multi-line'}
        @input=${this.handleInput}
        @beforeinput=${this.handleBeforeInput}
        @keydown=${this.handleKeyDown}
      ></div>
    `
  }
}
