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

  it('reports the service reason and retry delay for a rate-limited response', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({
      error: 'busy',
      message: 'AI services are busy. Please try again shortly.'
    }), {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '5' }
    }))

    await expect(new EnglishPromptGenerationClient({
      endpoint: 'https://service.example',
      fetch
    }).generate({
      yearLevel: 10,
      curriculum: 'Australian Victorian Curriculum',
      subject: 'English',
      writingType: 'essay',
      topic: 'Animal Farm',
      difficulty: 'medium',
      wordCount: { min: 400, max: 700 },
      count: 5
    })).rejects.toThrow(
      'Prompt generation failed: AI services are busy. Please try again shortly. Try again in 5 seconds.'
    )
  })

  it('reports the service quota message when the daily limit is reached', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({
      error: 'usage_limit',
      message: "The app's request limit has been reached. Minute limits reset each minute; daily limits reset at midnight in Australia/Melbourne."
    }), { status: 429 }))

    await expect(new EnglishPromptGenerationClient({
      endpoint: 'https://service.example',
      fetch
    }).generate({
      yearLevel: 10,
      curriculum: 'Australian Victorian Curriculum',
      subject: 'English',
      writingType: 'paragraph',
      topic: 'Animal Farm',
      difficulty: 'medium',
      wordCount: { min: 100, max: 180 },
      count: 5
    })).rejects.toThrow(
      "Prompt generation failed: The app's request limit has been reached. Minute limits reset each minute; daily limits reset at midnight in Australia/Melbourne."
    )
  })
})
