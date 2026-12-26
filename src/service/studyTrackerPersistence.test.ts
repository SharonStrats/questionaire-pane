import { afterEach, describe, expect, it, vi } from 'vitest'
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
      completed: true,
      subject: 'English',
      reminderTime: '09:00',
      resource: sym('https://pod.example/quizzes/vocabulary.ttl#this')
    }])

    const payload = webOperation.mock.calls[0][2].data as string
    expect(payload).toContain('@prefix wf:')
    expect(payload).toContain('wf:Tracker')
    expect(payload).toContain('wf:Task')
    expect(payload).toContain('wf:Closed')
    expect(payload).toContain('dc:title "Review vocabulary"')
    expect(payload).toContain('dc:date "2026-12-18"')
    expect(payload).toContain('dateDue "2026-12-18"')
    expect(payload).toContain('dc:subject "English"')
    expect(payload).toContain('reminderTime "09:00"')
    expect(payload).toContain('dc:relation')
    expect(payload).toContain('/quizzes/vocabulary.ttl#')
    expect(webOperation.mock.calls[0][2].contentType).toBe('text/turtle')
    expect(payload).not.toContain('questionaire-study-tracker:')
  })

  describe('when the Pod is briefly unreachable', () => {
    const document = sym('https://pod.example/questionaire/study-tracker/index.ttl')
    const user = sym('https://pod.example/profile/card#me')
    const storeWith = (_fetch: ReturnType<typeof vi.fn>, webOperation = vi.fn().mockResolvedValue(new Response(null, { status: 201 }))) => ({
      fetcher: { _fetch, webOperation, load: vi.fn().mockResolvedValue(new Response(null, { status: 200 })) },
      removeDocument: vi.fn()
    }) as never

    afterEach(() => vi.useRealTimers())

    it('retries the save until the Pod is back', async () => {
      vi.useFakeTimers()
      const _fetch = vi.fn()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValue(new Response(null, { status: 201 }))
      const webOperation = vi.fn().mockResolvedValue(new Response(null, { status: 201 }))
      const saving = saveStudyTracker(storeWith(_fetch, webOperation), user, { document, tasks: [] }, [])

      await vi.advanceTimersByTimeAsync(2_000)

      await expect(saving).resolves.toEqual({ document, tasks: [] })
      expect(_fetch).toHaveBeenCalledTimes(2)
      expect(webOperation).toHaveBeenCalledTimes(1)
    })

    it('explains that the change was not saved when the Pod stays unreachable', async () => {
      vi.useFakeTimers()
      const _fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
      const saving = saveStudyTracker(storeWith(_fetch), user, { document, tasks: [] }, [])
      const assertion = expect(saving).rejects.toThrow(
        'Your Pod could not be reached. It may be restarting, so your latest change was not saved. Please try again in a minute.'
      )

      await vi.advanceTimersByTimeAsync(30_000)

      await assertion
      expect(_fetch).toHaveBeenCalledTimes(5)
    })

    it('does not retry server errors', async () => {
      const _fetch = vi.fn().mockResolvedValue(new Response(null, { status: 500 }))
      await expect(saveStudyTracker(storeWith(_fetch), user, { document, tasks: [] }, []))
        .rejects.toThrow('HTTP 500')
      expect(_fetch).toHaveBeenCalledTimes(1)
    })
  })
})
