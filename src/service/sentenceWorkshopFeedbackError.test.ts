import { describe, expect, it, vi } from 'vitest'
import { SentenceWorkshopClient } from './sentenceWorkshopClient'
import { SentenceLinkWorkshopClient } from './sentenceLinkWorkshopClient'

const endpoint = 'https://quiz.example'
const input = {
  paragraph: 'The rain stopped. We went outside.',
  assignment: 'Describe your day.',
  grade: 10,
  assistanceLevel: 'identify' as const
}

describe('Sentence Workshop feedback failures', () => {
  it('shows the application quota message and reset time for sentence analysis', async () => {
    const message = "The app's AI request limit has been reached. Daily limits reset at midnight in UTC."
    const fetch = vi.fn().mockResolvedValue(Response.json({ error: 'rate_limited', message }, { status: 429 }))
    await expect(new SentenceWorkshopClient({ endpoint, fetch }).assess({
      ...input, sentence: 'The rain stopped.', sentenceIndex: 0, sentenceCount: 2
    })).rejects.toMatchObject({ message, code: 'http' })
  })

  it.each([
    [429, 'busy', 'AI feedback is busy. Please try again shortly.'],
    [502, 'ai_unavailable', 'AI feedback is unavailable right now. Please try again later.']
  ])('explains HTTP %i when evaluating links', async (status, error, message) => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ error }, { status }))
    await expect(new SentenceLinkWorkshopClient({ endpoint, fetch }).assess({
      ...input,
      reviewedSentences: [{ position: 0, text: 'The rain stopped.' }, { position: 1, text: 'We went outside.' }]
    })).rejects.toMatchObject({ message, code: 'http' })
  })
})
