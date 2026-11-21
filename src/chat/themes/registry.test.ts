import { describe, expect, it } from 'vitest'
import { defaultChatBubbleTheme, getChatBubbleTheme } from './registry'

describe('chat bubble theme registry', () => {
  it('provides a usable default and falls back for unknown saved themes', () => {
    expect(defaultChatBubbleTheme.id).toBe('classic')
    expect(defaultChatBubbleTheme.incoming).toBeTruthy()
    expect(getChatBubbleTheme('missing').id).toBe(defaultChatBubbleTheme.id)
  })

  it('keeps incoming and outgoing artwork distinct', () => {
    expect(defaultChatBubbleTheme.incoming).not.toBe(defaultChatBubbleTheme.outgoing)
  })
})
