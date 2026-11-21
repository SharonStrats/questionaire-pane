// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { englishReadingTexts, loadEnglishReadingText } from './englishReadingTexts'
import { englishParagraphPrompts } from './englishParagraphPrompts'
import { englishEssayPrompts } from './englishEssayPrompts'

describe('English source readings', () => {
  it('marks curated analytical prompts and supplies sample readings', () => {
    const paragraphPrompts = englishParagraphPrompts.filter(prompt => prompt.requiresSourceText)
    const essayPrompts = englishEssayPrompts.filter(prompt => prompt.requiresSourceText)

    expect(paragraphPrompts).toHaveLength(8)
    expect(essayPrompts).toHaveLength(10)
    expect(paragraphPrompts.every(prompt => prompt.readingId)).toBe(true)
    expect(essayPrompts.every(prompt => prompt.readingId)).toBe(true)
  })

  it('extracts readable paragraphs from a source edition', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => '<html><main><p>First paragraph.</p><p>Second paragraph.</p></main></html>'
    })

    const text = await loadEnglishReadingText(englishReadingTexts['the-open-window'], fetch)

    expect(text).toBe('First paragraph.\n\nSecond paragraph.')
    expect(fetch).toHaveBeenCalledWith(englishReadingTexts['the-open-window'].textUrl)
  })
})
