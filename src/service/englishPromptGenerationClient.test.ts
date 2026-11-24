import { describe, expect, it, vi } from 'vitest'
import { EnglishPromptGenerationClient } from './englishPromptGenerationClient'

describe('EnglishPromptGenerationClient', () => {
  it('uses essay timing for generated essay prompts', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({
      prompts: [{
        title: 'Technology and society',
        instruction: 'Should technology shape education?',
        suggestedWordCount: '500–800 words',
        writingType: 'essay',
        skills: ['Argument'],
        rubric: []
      }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))

    const prompts = await new EnglishPromptGenerationClient({
      endpoint: 'https://service.example',
      fetch
    }).generate({
      yearLevel: 9,
      curriculum: 'Australian Victorian Curriculum',
      subject: 'English',
      writingType: 'essay',
      topic: 'technology and society',
      difficulty: 'medium',
      wordCount: { min: 500, max: 800 },
      count: 10
    })

    expect(prompts[0].suggestedMinutes).toBe('30–45 minutes')
  })

  it('links generated analytical prompts to source reading', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({
      prompts: [{
        title: 'Analytical writing',
        instruction: 'Analyse how the author creates tension.',
        suggestedWordCount: '500–800 words',
        writingType: 'analytical',
        skills: ['Analysis'],
        rubric: []
      }]
    }), { status: 200 }))

    const prompts = await new EnglishPromptGenerationClient({
      endpoint: 'https://service.example',
      fetch
    }).generate({
      yearLevel: 9,
      curriculum: 'Australian Victorian Curriculum',
      subject: 'English',
      writingType: 'essay',
      topic: 'short stories',
      difficulty: 'medium',
      wordCount: { min: 500, max: 800 },
      count: 10
    })

    expect(prompts[0].requiresSourceText).toBe(true)
    expect(prompts[0].readingId).toBe('the-open-window')
  })
})
