// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import { html, render } from 'lit'
import './FormattedTextEditor'
import './FormattingToolbar'
import { applyTextFormat, renderFormattedText } from './formatting'

describe('questionaire text formatting', () => {
  it('finds the question editor from a nested actions toolbar and emits a draft input', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`
      <div>
        <questionaire-pane-formatted-text-editor .value=${'H2O'}></questionaire-pane-formatted-text-editor>
        <div><questionaire-pane-formatting-toolbar></questionaire-pane-formatting-toolbar></div>
      </div>
    `, container)
    const editor = container.querySelector('questionaire-pane-formatted-text-editor') as HTMLElement & {
      value: string
      updateComplete: Promise<void>
    }
    const toolbar = container.querySelector('questionaire-pane-formatting-toolbar') as HTMLElement & {
      updateComplete: Promise<void>
    }
    await editor.updateComplete
    await toolbar.updateComplete
    const text = editor.querySelector('[contenteditable="true"]')!.firstChild!
    const range = document.createRange()
    range.setStart(text, 1)
    range.setEnd(text, 2)
    const selection = document.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    let draftInput = false
    editor.addEventListener('input', () => { draftInput = true })
    toolbar.shadowRoot!.querySelector<HTMLElement>('solid-ui-button[aria-label="Subscript"]')!.click()
    await editor.updateComplete
    expect(editor.value).toBe('H[[sub:2]]O')
    expect(draftInput).toBe(true)
    container.remove()
  })

  it('applies its multiline editing styles when rendered inside a card shadow root', async () => {
    const card = document.createElement('div')
    const root = card.attachShadow({ mode: 'open' })
    document.body.append(card)
    render(html`<questionaire-pane-formatted-text-editor></questionaire-pane-formatted-text-editor>`, root)
    const editor = root.querySelector('questionaire-pane-formatted-text-editor') as HTMLElement & {
      value: string
      updateComplete: Promise<void>
    }
    await editor.updateComplete

    const editable = editor.querySelector<HTMLElement>('[contenteditable="true"]')!
    expect(editor.querySelector('style')).not.toBeNull()
    editable.focus()
    expect(root.activeElement).toBe(editable)
    editable.textContent = 'A question\nwith a second line'
    editable.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }))
    await editor.updateComplete
    expect(editor.value).toBe('A question\nwith a second line')
    card.remove()
  })

  it('preserves line breaks from contenteditable block elements', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`<questionaire-pane-formatted-text-editor></questionaire-pane-formatted-text-editor>`, container)
    const editor = container.firstElementChild as HTMLElement & {
      value: string
      updateComplete: Promise<void>
    }
    await editor.updateComplete

    const editable = editor.querySelector<HTMLElement>('[contenteditable="true"]')!
    editable.innerHTML = '<div>First line</div><div>Second line</div>'
    editable.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }))

    expect(editor.value).toBe('First line\nSecond line')
    container.remove()
  })

  it('preserves pasted HTML bullets as semantic lists and serialized bullet lines', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`<questionaire-pane-formatted-text-editor .value=${'- First\n- Second'}></questionaire-pane-formatted-text-editor>`, container)
    const editor = container.firstElementChild as HTMLElement & {
      value: string
      updateComplete: Promise<void>
    }
    await editor.updateComplete

    const editable = editor.querySelector<HTMLElement>('[contenteditable="true"]')!
    expect(editable.querySelectorAll('ul > li')).toHaveLength(2)
    editable.innerHTML = '<ul><li>First</li><li>Second</li></ul>'
    editable.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }))

    expect(editor.value).toBe('- First\n- Second')
    container.remove()
  })

  it('supports a compact single-line mode', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`<questionaire-pane-formatted-text-editor single-line></questionaire-pane-formatted-text-editor>`, container)
    const editor = container.firstElementChild as HTMLElement & { updateComplete: Promise<void> }
    await editor.updateComplete

    const editable = editor.querySelector('[contenteditable="true"]') as HTMLElement
    expect(editable.getAttribute('aria-multiline')).toBe('false')
    expect(editable.classList.contains('single-line')).toBe(true)
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    editable.dispatchEvent(enter)
    expect(enter.defaultPrevented).toBe(true)
    container.remove()
  })

  it('does not replace editable contents when input updates the value', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`<questionaire-pane-formatted-text-editor .value=${'abc'}></questionaire-pane-formatted-text-editor>`, container)
    const editor = container.firstElementChild as HTMLElement
    await (editor as HTMLElement & { updateComplete: Promise<void> }).updateComplete
    const editable = editor.querySelector('[contenteditable="true"]') as HTMLElement
    editable.textContent = 'abcd'
    const editableTextNode = editable.firstChild
    expect(editable.classList.contains('multi-line')).toBe(true)

    ;(editor as HTMLElement & { value: string }).value = 'abcd'
    await (editor as HTMLElement & { updateComplete: Promise<void> }).updateComplete

    expect(editable.textContent).toBe('abcd')
    expect(editable.firstChild).toBe(editableTextNode)
    container.remove()
  })

  it('inserts text at the active editor selection', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`<questionaire-pane-formatted-text-editor .value=${'Before after'}></questionaire-pane-formatted-text-editor>`, container)
    const editor = container.firstElementChild as HTMLElement & {
      insertTextAtSelection: (text: string) => void
      updateComplete: Promise<void>
      value: string
    }
    await editor.updateComplete
    const editable = editor.querySelector('[contenteditable="true"]')!
    const text = editable.firstChild!
    const selection = document.getSelection()!
    const range = document.createRange()
    range.setStart(text, 'Before '.length)
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)

    editor.insertTextAtSelection('[____]')

    expect(editor.value).toBe('Before [____]after')
    expect(editable.textContent).toBe('Before [____]after')
    container.remove()
  })

  it('inserts text at the last editor selection after focus moves to a button', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`<questionaire-pane-formatted-text-editor .value=${'Before after'}></questionaire-pane-formatted-text-editor>`, container)
    const editor = container.firstElementChild as HTMLElement & {
      insertTextAtSelection: (text: string) => void
      updateComplete: Promise<void>
      value: string
    }
    await editor.updateComplete
    const editable = editor.querySelector('[contenteditable="true"]')!
    const text = editable.firstChild!
    const selection = document.getSelection()!
    const range = document.createRange()
    range.setStart(text, 'Before '.length)
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
    selection.removeAllRanges()

    editor.insertTextAtSelection('[____]')

    expect(editor.value).toBe('Before [____]after')
    container.remove()
  })

  it('formats the selected DOM text and keeps the formatted value', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`<questionaire-pane-formatted-text-editor .value=${'H2O'}></questionaire-pane-formatted-text-editor>`, container)
    const editor = container.firstElementChild as HTMLElement & {
      formatSelection: (format: 'subscript' | 'superscript') => void
      updateComplete: Promise<void>
      value: string
    }
    await editor.updateComplete
    const text = editor.querySelector('[contenteditable="true"]')!.firstChild!
    const selection = document.getSelection()!
    const range = document.createRange()
    range.setStart(text, 1)
    range.setEnd(text, 2)
    selection.removeAllRanges()
    selection.addRange(range)

    editor.formatSelection('subscript')
    await editor.updateComplete

    expect(editor.value).toBe('H[[sub:2]]O')
    expect(editor.querySelector('sub')?.textContent).toBe('2')
    container.remove()
  })

  it('removes formatting when the same selected formatted text is toggled again', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`<questionaire-pane-formatted-text-editor .value=${'H[[sub:2]]O'}></questionaire-pane-formatted-text-editor>`, container)
    const editor = container.firstElementChild as HTMLElement & {
      formatSelection: (format: 'subscript' | 'superscript') => void
      updateComplete: Promise<void>
      value: string
    }
    await editor.updateComplete
    const text = editor.querySelector('sub')!.firstChild!
    const selection = document.getSelection()!
    const range = document.createRange()
    range.selectNodeContents(text)
    selection.removeAllRanges()
    selection.addRange(range)

    editor.formatSelection('subscript')
    await editor.updateComplete

    expect(editor.value).toBe('H2O')
    expect(editor.querySelector('sub')).toBeNull()
    container.remove()
  })

  it('wraps the selected text with the explicit subscript representation', () => {
    expect(applyTextFormat('H2O', 1, 2, 'subscript')).toEqual({
      value: 'H[[sub:2]]O',
      start: 7,
      end: 8
    })
  })

  it('wraps superscript selections and toggles the same selection off', () => {
    const formatted = applyTextFormat('x2', 1, 2, 'superscript')
    expect(formatted.value).toBe('x[[sup:2]]')
    expect(applyTextFormat(formatted.value, formatted.start, formatted.end, 'superscript')).toEqual({
      value: 'x2',
      start: 1,
      end: 2
    })
  })

  it('supports Markdown-style bold, italic, and bullet-list formatting', () => {
    expect(applyTextFormat('hello', 0, 5, 'bold').value).toBe('**hello**')
    expect(applyTextFormat('hello', 0, 5, 'italic').value).toBe('*hello*')
    expect(applyTextFormat('one\ntwo', 0, 7, 'bullet').value).toBe('- one\n- two')
    const container = document.createElement('div')
    document.body.append(container)
    render(html`${renderFormattedText('**Bold** and *italic*\n- One\n- Two')}`, container)
    expect(container.querySelector('strong')?.textContent).toBe('Bold')
    expect(container.querySelector('em')?.textContent).toBe('italic')
    expect(container.textContent).toContain('One')
    container.remove()
  })

  it('does not change the value when there is no selection', () => {
    expect(applyTextFormat('plain', 2, 2, 'subscript')).toEqual({
      value: 'plain',
      start: 2,
      end: 2
    })
  })

  it('renders persisted formatting as semantic subscript and superscript elements', () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`${renderFormattedText('H[[sub:2]]O and x[[sup:2]]')}`, container)

    expect(container.querySelector('sub')?.textContent).toBe('2')
    expect(container.querySelector('sup')?.textContent).toBe('2')
    container.remove()
  })

  it('round-trips persisted markup through the editor serialization', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`<questionaire-pane-formatted-text-editor .value=${'H[[sub:2]]O'}></questionaire-pane-formatted-text-editor>`, container)
    const editor = container.firstElementChild as HTMLElement & {
      updateComplete: Promise<void>
      value: string
    }
    await editor.updateComplete
    const editable = editor.querySelector('[contenteditable="true"]') as HTMLElement
    expect(editable.querySelector('sub')?.textContent).toBe('2')
    editable.dispatchEvent(new Event('input', { bubbles: true }))
    expect(editor.value).toBe('H[[sub:2]]O')
    container.remove()
  })

  it('uses the active format for subsequently typed characters and switches modes', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`<questionaire-pane-formatted-text-editor .value=${''}></questionaire-pane-formatted-text-editor>`, container)
    const editor = container.firstElementChild as HTMLElement & {
      toggleFormat: (format: 'subscript' | 'superscript') => void
      isFormatActive: (format: 'subscript' | 'superscript') => boolean
      updateComplete: Promise<void>
      value: string
    }
    await editor.updateComplete
    const editable = editor.querySelector('[contenteditable="true"]') as HTMLElement
    editable.focus()
    editor.toggleFormat('subscript')
    expect(editor.isFormatActive('subscript')).toBe(true)
    expect(editor.isFormatActive('superscript')).toBe(false)

    editable.dispatchEvent(new InputEvent('beforeinput', {
      bubbles: true,
      inputType: 'insertText',
      data: '2',
      cancelable: true
    }))
    expect(editor.value).toBe('[[sub:2]]')
    expect(editable.querySelector('sub')?.textContent).toBe('2')

    editor.toggleFormat('superscript')
    expect(editor.isFormatActive('subscript')).toBe(false)
    expect(editor.isFormatActive('superscript')).toBe(true)
    editor.toggleFormat('superscript')
    expect(editor.isFormatActive('superscript')).toBe(false)
    container.remove()
  })

  it('returns the caret to normal text when the active format is toggled off', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`<questionaire-pane-formatted-text-editor .value=${''}></questionaire-pane-formatted-text-editor>`, container)
    const editor = container.firstElementChild as HTMLElement & {
      toggleFormat: (format: 'subscript' | 'superscript') => void
      insertTextAtSelection: (text: string) => void
      updateComplete: Promise<void>
      value: string
    }
    await editor.updateComplete
    const editable = editor.querySelector('[contenteditable="true"]') as HTMLElement
    editable.focus()
    editor.toggleFormat('subscript')
    editable.dispatchEvent(new InputEvent('beforeinput', {
      bubbles: true,
      inputType: 'insertText',
      data: '2',
      cancelable: true
    }))
    editor.toggleFormat('subscript')
    editor.insertTextAtSelection('O')

    expect(editor.value).toBe('[[sub:2]]O')
    expect(editable.querySelector('sub')?.textContent).toBe('2')
    expect(editable.textContent).toBe('2O')
    container.remove()
  })
})
