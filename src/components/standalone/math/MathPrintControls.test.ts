// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import MathPrintControls from './MathPrintControls'

afterEach(() => {
  document.body.replaceChildren()
})

describe('MathPrintControls', () => {
  it('offers worksheet counts from 10 through 50 in increments of five', async () => {
    const element = new MathPrintControls()
    document.body.append(element)
    await element.updateComplete

    expect(Array.from(element.shadowRoot!.querySelectorAll('option'), option => option.textContent))
      .toEqual(['10 questions', '15 questions', '20 questions', '25 questions', '30 questions',
        '35 questions', '40 questions', '45 questions', '50 questions'])
    expect(element.shadowRoot!.querySelector('h2')?.textContent).toContain('Make a worksheet')
    expect(element.shadowRoot!.querySelector('solid-ui-button')?.textContent).toContain('Preview worksheet')
  })
})
