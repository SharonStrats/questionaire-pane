// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import MathCelebration from './MathCelebration'

it('announces a perfect round and renders three fireworks bursts', async () => {
  const celebration = new MathCelebration()
  document.body.append(celebration)
  await celebration.updateComplete

  expect(celebration.shadowRoot?.querySelector('[role="status"]')?.textContent).toContain('Perfect round!')
  expect(celebration.shadowRoot?.querySelectorAll('.burst')).toHaveLength(3)
})
