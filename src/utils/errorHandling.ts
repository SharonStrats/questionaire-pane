import { error as debugError } from './debug'

const fetcherErrorPattern = /Fetcher:\s*</i

export function userFacingError (caught: unknown, fallback: string, context: string): string {
  debugError(context, caught)
  const message = caught instanceof Error ? caught.message.trim() : ''
  return userFacingMessage(message, fallback, context)
}

export function userFacingMessage (message: string, fallback: string, context: string): string {
  if (!message || fetcherErrorPattern.test(message)) {
    if (message) debugError(context, message)
    return fallback
  }
  return message
}
