import { html, nothing } from 'lit'
import type { ChatBubbleTheme, ChatBubbleSide } from './types'

export function renderChatBubble (
  text: string,
  side: ChatBubbleSide,
  theme: ChatBubbleTheme,
  senderName?: string
) {
  const artwork = side === 'incoming' ? theme.incoming : theme.outgoing
  const color = side === 'incoming'
    ? theme.incomingTextColor ?? theme.textColor
    : theme.outgoingTextColor ?? theme.textColor

  return html`
    <div
      class="chat-bubble chat-bubble--${side}"
      style=${`--chat-bubble-art: url("${artwork}"); --chat-bubble-color: ${color}`}
    >
      ${senderName ? html`<strong>${senderName}</strong>` : nothing}
      <span class="chat-bubble-text">${text}</span>
    </div>
  `
}
