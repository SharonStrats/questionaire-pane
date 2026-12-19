import { describe, expect, it, vi } from 'vitest'
import { sym } from 'rdflib'
import { saveStudyTracker } from './studyTrackerPersistence'

describe('study tracker persistence', () => {
  it('writes the single tracker and its tasks as Turtle using workflow vocabulary', async () => {
    const webOperation = vi.fn().mockResolvedValue(new Response(null, { status: 201 }))
    const store = {
      fetcher: {
        _fetch: vi.fn().mockResolvedValue(new Response(null, { status: 201 })),
        webOperation,
        load: vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
      },
      removeDocument: vi.fn()
    } as never
    const document = sym('https://pod.example/questionaire/study-tracker/index.ttl')
    const user = sym('https://pod.example/profile/card#me')

    await saveStudyTracker(store, user, { document, tasks: [] }, [{
      id: 'task-1',
      date: '2026-12-18',
      text: 'Review vocabulary',
      completed: true
    }])

    const payload = webOperation.mock.calls[0][2].data as string
    expect(payload).toContain('@prefix wf:')
    expect(payload).toContain('wf:Tracker')
    expect(payload).toContain('wf:Task')
    expect(payload).toContain('wf:Closed')
    expect(payload).toContain('dc:title "Review vocabulary"')
    expect(payload).toContain('dc:date "2026-12-18"')
    expect(webOperation.mock.calls[0][2].contentType).toBe('text/turtle')
    expect(payload).not.toContain('questionaire-study-tracker:')
  })
})
