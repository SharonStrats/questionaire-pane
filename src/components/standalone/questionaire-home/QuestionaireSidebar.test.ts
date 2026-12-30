// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest'
import QuestionaireSidebar from './QuestionaireSidebar'

afterEach(() => {
  document.body.replaceChildren()
})

it('shows the English practice entries and dispatches their selections', async () => {
  const sidebar = new QuestionaireSidebar()
  const selections: Array<{ nav: string, activity?: string }> = []
  sidebar.addEventListener('questionaire-sidebar-select', event => {
    selections.push((event as CustomEvent<{ nav: string, activity?: string }>).detail)
  })
  document.body.append(sidebar)
  await sidebar.updateComplete

  const buttons = Array.from(sidebar.querySelectorAll<HTMLButtonElement>('button'))
  expect(buttons.map(button => button.textContent?.trim())).toEqual(expect.arrayContaining([
    'Paragraph Practice',
    'Essay Practice',
    'Sentence Workshop'
  ]))

  buttons.find(button => button.textContent?.includes('Paragraph Practice'))?.click()
  buttons.find(button => button.textContent?.includes('Essay Practice'))?.click()
  buttons.find(button => button.textContent?.includes('Sentence Workshop'))?.click()

  expect(selections).toEqual([
    { nav: 'writing-practice', activity: 'paragraph' },
    { nav: 'writing-practice', activity: 'essay' },
    { nav: 'sentence-workshop' }
  ])
})
