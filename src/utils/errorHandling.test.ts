import { describe, expect, it, vi } from 'vitest'
import { userFacingError, userFacingMessage } from './errorHandling'

describe('error handling', () => {
  it('hides Fetcher details and logs the original error', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const caught = new Error('Unable to load data: Fetcher: <https://pod.example/resource>')

    expect(userFacingError(caught, 'Unable to load the resource.', 'Resource load failed'))
      .toBe('Unable to load the resource.')
    expect(log).toHaveBeenCalledWith('Resource load failed', caught)
    log.mockRestore()
  })

  it('preserves useful non-Fetcher messages', () => {
    expect(userFacingMessage('The resource is unavailable.', 'Unable to load the resource.', 'Resource load failed'))
      .toBe('The resource is unavailable.')
  })
})
