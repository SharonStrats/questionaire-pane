// @vitest-environment happy-dom
import { css } from 'lit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import QuestionairePrintDialog from './QuestionairePrintDialog'

vi.mock('./QuizWorksheet.styles.css', () => ({ default: css`:host { .worksheet { margin: 0; } }` }))

afterEach(() => {
  document.body.replaceChildren()
})

describe('Questionnaire print dialog', () => {
  it('loads resource text and previews it with line breaks preserved', async () => {
    const dialog = new QuestionairePrintDialog()
    dialog.heading = 'Notes'
    dialog.loadContent = async () => '# Heading\n\nSecond <line>'
    document.body.append(dialog)
    await new Promise(resolve => setTimeout(resolve, 0))
    await dialog.updateComplete

    const root = dialog.shadowRoot!
    expect(root.querySelector('.questionaire-print-body pre')?.textContent).toBe('# Heading\n\nSecond <line>')
    const frame = root.querySelector('iframe') as HTMLIFrameElement
    expect(frame.srcdoc).toContain('Second &lt;line&gt;')
    expect(frame.srcdoc).toContain('<title>Notes</title>')
  })

  it('renders Markdown as formatted HTML without repeating the document title', async () => {
    const dialog = new QuestionairePrintDialog()
    dialog.heading = 'Notes'
    dialog.format = 'markdown'
    dialog.content = '# Notes\n\n## Section\n\n- **Key** idea'
    document.body.append(dialog)
    await dialog.updateComplete

    const body = dialog.shadowRoot!.querySelector('.questionaire-print-body')!
    expect(body.querySelector('h1')).toBeNull()
    expect(body.querySelector('h2')?.textContent).toBe('Section')
    expect(body.querySelector('li strong')?.textContent).toBe('Key')
  })

  it('shows the load error and disables printing when the resource cannot be read', async () => {
    const dialog = new QuestionairePrintDialog()
    dialog.heading = 'Notes'
    dialog.loadContent = async () => { throw new Error('Unable to load this resource for printing (403).') }
    document.body.append(dialog)
    await new Promise(resolve => setTimeout(resolve, 0))
    await dialog.updateComplete

    const root = dialog.shadowRoot!
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('403')
    const buttons = Array.from(root.querySelectorAll('.questionaire-print-actions solid-ui-button'))
    expect(buttons.every(button => button.hasAttribute('disabled'))).toBe(true)
  })

  it('prints the diagram image for drawing questions in the preview and printable page', async () => {
    const image = 'data:image/png;base64,cG5n'
    const dialog = new QuestionairePrintDialog()
    dialog.heading = 'Cells'
    dialog.loadWorksheet = async () => ({
      instructions: '',
      questions: [{ type: 'diagram-drawing', prompt: 'Label the cell.', image, choices: [], items: [], responseKinds: [], answers: [] }]
    })
    document.body.append(dialog)
    await new Promise(resolve => setTimeout(resolve, 0))
    await dialog.updateComplete

    const root = dialog.shadowRoot!
    const preview = root.querySelector('.worksheet-diagram img')
    expect(preview?.getAttribute('src')).toBe(image)
    expect(preview?.getAttribute('alt')).toBe('Diagram to draw on and label')
    expect(root.querySelector('.worksheet-question')?.textContent).toContain('Draw on and label the diagram.')
    expect((root.querySelector('iframe') as HTMLIFrameElement).srcdoc).toContain(image)
  })
})
