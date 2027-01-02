// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { sym } from 'rdflib'
import { pokemonForPoints, type PokemonProgress } from '../../../service/pokemonProgress'
import PokemonCelebration from './PokemonCelebration'

function progress (): PokemonProgress {
  return {
    totalPoints: 10,
    pokemon: pokemonForPoints(10),
    progressDocument: sym('https://pod.example/quiz-progress/index.ttl'),
    pendingChoices: [],
    deferredChoiceLevels: [],
    currentStreak: 1,
    longestStreak: 1,
    lastStudyDate: null
  }
}

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

it('shows the companion celebration and removes it after the animation', async () => {
  vi.useFakeTimers()
  const celebration = new PokemonCelebration()
  celebration.progress = progress()
  celebration.percentage = 90
  document.body.append(celebration)
  await celebration.updateComplete

  expect(celebration.shadowRoot?.textContent).toContain('90% correct')
  expect(celebration.shadowRoot?.textContent).toContain('Venusaur is celebrating with you!')
  expect(celebration.shadowRoot?.querySelector('img')).not.toBeNull()

  vi.advanceTimersByTime(4500)
  expect(celebration.isConnected).toBe(false)
})
