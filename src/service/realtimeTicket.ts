import { appServicesFetch } from './appServicesFetch'

export async function fetchRealtimeTicket (endpoint: string, appServicesEndpoint = endpoint): Promise<string> {
  const origin = new URL(appServicesEndpoint).origin
  const response = await appServicesFetch(origin, '/realtime/')(`${origin}/realtime/ticket`, { method: 'POST' })
  if (!response.ok) {
    let detail = ''
    try {
      detail = (await response.text()).trim()
    } catch {
      // Keep the HTTP status when the server does not provide a readable body.
    }
    throw new Error(
      `Your WebID session could not be verified for realtime features (HTTP ${response.status}${detail ? `: ${detail}` : ''}).`
    )
  }
  const body = await response.json() as { ticket?: unknown }
  if (typeof body.ticket !== 'string' || !body.ticket) throw new Error('Realtime authentication did not return a ticket.')
  return body.ticket
}
