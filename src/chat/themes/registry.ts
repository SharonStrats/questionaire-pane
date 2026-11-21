import type { ChatBubbleTheme } from './types'

const assets = import.meta.glob('./assets/*.svg', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

const asset = (name: string): string | undefined => assets[`./assets/${name}.svg`]

const classicIncoming = asset('classic-incoming')
const classicOutgoing = asset('classic-outgoing')

export const chatBubbleThemes: ChatBubbleTheme[] = [
  {
    id: 'classic',
    name: 'Classic',
    description: 'A clean, soft-edged bubble for everyday conversations.',
    incoming: classicIncoming ?? '',
    outgoing: classicOutgoing ?? '',
    textColor: '#344054',
    incomingTextColor: '#344054',
    outgoingTextColor: '#ffffff',
    previewBackground: '#f8f9fc'
  }
]

export const defaultChatBubbleTheme = chatBubbleThemes[0]

export function getChatBubbleTheme (id: string | null | undefined): ChatBubbleTheme {
  return chatBubbleThemes.find(theme => theme.id === id) ?? defaultChatBubbleTheme
}
