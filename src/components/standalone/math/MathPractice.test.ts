// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import MathPractice from './MathPractice'
import TimesTablesRound from './TimesTablesRound'
import type TimesTablesSettings from './TimesTablesSettings'
import type FractionsSettings from './FractionsSettings'
import type FractionsRound from './FractionsRound'
import type DivisionSettings from './DivisionSettings'
import type DivisionRound from './DivisionRound'
import type AlgebraSettings from './AlgebraSettings'

if (!HTMLElement.prototype.attachInternals) {
  Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
    configurable: true,
    value: () => ({ setFormValue: () => {}, setValidity: () => {}, form: null })
  })
}

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

function click (root: ShadowRoot, label: string): void {
  const control = Array.from(root.querySelectorAll<HTMLElement>('button, solid-ui-button'))
    .find(element => element.textContent?.trim() === label)!
  control.click()
}

it('lets the learner select, clear and toggle tables, start a round, and return to the same settings', async () => {
  const math = new MathPractice()
  document.body.append(math)
  await math.updateComplete
  const root = math.shadowRoot!
  click(root, 'Open Times tables')
  await math.updateComplete
  const settings = root.querySelector<TimesTablesSettings>('questionaire-times-tables-settings')!
  await settings.updateComplete
  const settingsRoot = settings.shadowRoot!
  const start = () => Array.from(settingsRoot.querySelectorAll('solid-ui-button'))
    .find(button => button.textContent?.trim() === 'Start practice')!
  expect(settingsRoot.querySelectorAll('button[aria-pressed]')).toHaveLength(12)
  expect(start().hasAttribute('disabled')).toBe(true)

  click(settingsRoot, 'Select all')
  await math.updateComplete
  await settings.updateComplete
  expect(settingsRoot.querySelectorAll('button[aria-pressed=true]')).toHaveLength(12)

  click(settingsRoot, 'Clear selection')
  await math.updateComplete
  await settings.updateComplete
  expect(settingsRoot.querySelectorAll('button[aria-pressed=true]')).toHaveLength(0)
  expect(start().hasAttribute('disabled')).toBe(true)

  click(settingsRoot, '2')
  await math.updateComplete
  await settings.updateComplete
  expect(start().hasAttribute('disabled')).toBe(false)
  click(settingsRoot, 'Start practice')
  await math.updateComplete
  const round = root.querySelector<TimesTablesRound>('questionaire-times-tables-round')!
  await round.updateComplete
  expect(round.shadowRoot!.querySelector('#progress')?.textContent).toBe('Question 1 of 10')
  expect(round.shadowRoot!.querySelector('#prompt')?.textContent).toMatch(/^2 × /)

  click(round.shadowRoot!, 'Back to settings')
  await math.updateComplete
  const returned = root.querySelector<TimesTablesSettings>('questionaire-times-tables-settings')!
  await returned.updateComplete
  expect(returned.shadowRoot!.querySelector('button[aria-pressed=true]')?.textContent?.trim()).toBe('2')
})

it('shows the Math Practice hero, opens Fractions settings, and starts a fraction round', async () => {
  const math = new MathPractice()
  document.body.append(math)
  await math.updateComplete
  const root = math.shadowRoot!
  expect(root.querySelector('h1')?.textContent).toBe('Math Practice')
  expect(root.textContent).toContain('Fractions')

  click(root, 'Open Fractions')
  await math.updateComplete
  const settings = root.querySelector<FractionsSettings>('questionaire-fractions-settings')!
  await settings.updateComplete
  const settingsRoot = settings.shadowRoot!
  expect(settingsRoot.querySelector('solid-ui-combobox[aria-label="Operations"]')).not.toBeNull()
  expect(settingsRoot.querySelector('solid-ui-combobox[aria-label="Denominators"]')).not.toBeNull()

  click(settingsRoot, 'Start practice')
  await math.updateComplete
  const round = root.querySelector<FractionsRound>('questionaire-fractions-round')!
  await round.updateComplete
  expect(round.shadowRoot?.querySelector('h2')?.textContent).toBe('Card 1 of 10')
  expect(round.shadowRoot?.querySelector('#numerator')).not.toBeNull()
  expect(round.shadowRoot?.querySelector('#denominator')).not.toBeNull()
})

it('opens Algebra Mechanics settings with all four skills selected', async () => {
  const math = new MathPractice()
  document.body.append(math)
  await math.updateComplete
  const root = math.shadowRoot!
  click(root, 'Open Algebra mechanics')
  await math.updateComplete
  const settings = root.querySelector<AlgebraSettings>('questionaire-algebra-settings')!
  await settings.updateComplete

  expect(settings.shadowRoot?.querySelector('h1')?.textContent).toBe('Algebra mechanics')
  expect(settings.shadowRoot?.querySelector('solid-ui-combobox[aria-label="Algebra skill"]')).not.toBeNull()
})

it('restores assigned table selections and question count', async () => {
  const math = new MathPractice()
  math.initialModule = 'multiplication'
  math.initialTables = [2, 5]
  math.initialQuestionCount = 3
  document.body.append(math)
  await math.updateComplete
  await math.updateComplete
  const settings = math.shadowRoot!.querySelector<TimesTablesSettings>('questionaire-times-tables-settings')!
  await settings.updateComplete
  const settingsRoot = settings.shadowRoot!
  expect(settingsRoot.querySelectorAll('button[aria-pressed=true]')).toHaveLength(2)
  expect(Array.from(settingsRoot.querySelectorAll('button[aria-pressed=true]')).map(button => button.textContent?.trim()))
    .toEqual(['2', '5'])

  const start = Array.from(settingsRoot.querySelectorAll('solid-ui-button'))
    .find(button => button.textContent?.trim() === 'Start practice')!
  ;(start as HTMLElement).click()
  await math.updateComplete
  const round = math.shadowRoot!.querySelector<TimesTablesRound>('questionaire-times-tables-round')!
  await round.updateComplete
  expect(round.shadowRoot!.querySelector('#progress')?.textContent).toBe('Question 1 of 3')
})

it('opens long division settings and starts a quotient and remainder round', async () => {
  const math = new MathPractice()
  document.body.append(math)
  await math.updateComplete
  const root = math.shadowRoot!
  click(root, 'Open Long division')
  await math.updateComplete
  const settings = root.querySelector<DivisionSettings>('questionaire-division-settings')!
  await settings.updateComplete
  expect(settings.shadowRoot!.textContent).toContain('2-digit ÷ 1-digit')
  click(settings.shadowRoot!, 'Start practice')
  await math.updateComplete
  const round = root.querySelector<DivisionRound>('questionaire-division-round')!
  await round.updateComplete
  expect(round.shadowRoot!.querySelector('#progress')?.textContent).toBe('Question 1 of 10')
  expect(round.shadowRoot!.querySelector('#quotient')).not.toBeNull()
  expect(round.shadowRoot!.querySelector('#remainder')).not.toBeNull()
  expect(round.shadowRoot!.querySelector('.long-division')).not.toBeNull()
  expect(round.shadowRoot!.querySelector('.divisor')?.textContent).toMatch(/^\d+$/)
  expect(round.shadowRoot!.querySelector('.dividend')?.textContent).toMatch(/^\d+$/)
})

it('holds the correction, excludes feedback time, and tries slow or wrong facts only once', async () => {
  let now = 100
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  const round = new TimesTablesRound()
  round.tables = [2]
  round.questions = [
    { table: 2, multiplier: 1, product: 2 },
    { table: 2, multiplier: 2, product: 4 },
    { table: 2, multiplier: 3, product: 6 }
  ]
  document.body.append(round)
  await round.updateComplete
  const root = round.shadowRoot!
  const progress = () => root.querySelector('#progress')?.textContent
  const prompt = () => root.querySelector('#prompt')?.textContent
  const input = () => root.querySelector<HTMLInputElement>('#answer')!
  const submit = async (answer: number, elapsedMs: number) => {
    now += elapsedMs
    input().value = String(answer)
    root.querySelector('form')!.dispatchEvent(new SubmitEvent('submit', { cancelable: true }))
    await round.updateComplete
  }
  const next = async () => {
    click(root, 'Continue')
    await round.updateComplete
  }

  await submit(99, 4000)
  expect(progress()).toBe('Question 1 of 3')
  expect(root.querySelector('.correction')?.textContent).toContain('The correct answer is 2')
  expect(input().readOnly).toBe(true)
  expect(root.activeElement).toBe(root.querySelector('.correction'))
  now += 60000
  await next()

  await submit(4, 2999.9)
  expect(progress()).toBe('Question 3 of 3')
  await submit(6, 7000)
  expect(progress()).toBe('Retry 1 of 2')
  expect(prompt()).toBe('2 × 1')
  expect(input().value).toBe('')
  expect(root.activeElement).toBe(input())
  await submit(99, 1000)
  expect(root.querySelector('.correction')?.textContent).toContain('The correct answer is 2')
  await next()

  expect(progress()).toBe('Retry 2 of 2')
  expect(prompt()).toBe('2 × 3')
  await submit(6, 7000)
  expect(root.querySelector('#complete')?.textContent).toBe('Practice complete')
  expect(root.textContent).toContain('2 of 3 correct in the first round.')
  expect(root.textContent).toContain('1 of 2 correct in the retry.')
})
