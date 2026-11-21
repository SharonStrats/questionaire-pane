export type ChatBubbleSide = 'incoming' | 'outgoing'

export type ChatBubbleTheme = {
  id: string
  name: string
  description: string
  incoming: string
  outgoing: string
  textColor: string
  incomingTextColor?: string
  outgoingTextColor?: string
  previewBackground: string
}
