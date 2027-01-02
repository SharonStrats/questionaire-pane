export const workshopFeedbackUnavailable = 'AI feedback is unavailable right now. Please try again later.'
export const workshopFeedbackTimeout = 'AI feedback took too long. Please try again.'

export function workshopFeedbackSignal (): AbortSignal {
  // Allow the provider's 120-second deadline to return its own error first.
  return AbortSignal.timeout(130_000)
}

export async function workshopFeedbackHttpMessage (response: Response): Promise<string> {
  if (response.status === 401) return 'Please log in again to use AI feedback.'
  if (response.status === 403) return 'This account is not allowed to use AI feedback.'
  if (response.status === 504) return workshopFeedbackTimeout
  if (response.status >= 500) return workshopFeedbackUnavailable

  const body = await response.json().catch(() => null) as { error?: unknown, message?: unknown } | null
  if (response.status === 429) {
    if (body?.error === 'busy') return 'AI feedback is busy. Please try again shortly.'
    if (typeof body?.message === 'string' && body.message.trim()) return body.message
    return 'The AI request limit has been reached. Please wait before trying again.'
  }
  if (typeof body?.message === 'string' && body.message.trim()) return body.message
  return `This request could not be analysed (HTTP ${response.status}).`
}
