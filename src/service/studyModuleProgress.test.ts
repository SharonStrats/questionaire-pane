import { describe, expect, it, vi } from 'vitest'
import { LiveStore, sym } from 'rdflib'
import { completeStudyModuleStep, loadStudyModuleProgress } from './studyModuleProgress'

const user = sym('https://pod.example/profile/card#me')
const workspace = 'https://pod.example/Questionnaires/'
const moduleUri = `${workspace}study-modules/essay/index.ttl`

describe('Study Module progress', () => {
  it.each([moduleUri, `${workspace}${'Long%20module%20title%20%C2%A0'.repeat(20)}/index.ttl`])('saves and reloads a completed document step in the learner Pod (%#)', async uri => {
    const store = new LiveStore(undefined)
    const fetcher = store.fetcher
    const documents = new Map<string, string>()
    vi.spyOn(fetcher, 'webOperation').mockImplementation(async (method, target, options) => {
      const document = typeof target === 'string' ? target : target.value
      expect(document).toContain('study-module-progress')
      expect(document.split('/').pop()!.length).toBeLessThanOrEqual(255)
      const saved = documents.get(document)
      if (method === 'GET') {
        return Object.assign(new Response(null, { status: saved ? 200 : 404 }), { responseText: saved })
      }
      if (typeof options?.data !== 'string') throw new Error('Expected Turtle to save')
      documents.set(document, options.data)
      return new Response(null, { status: 201 })
    })
    vi.spyOn(fetcher, '_fetch').mockResolvedValue(new Response(null, { status: 201 }))

    const empty = await loadStudyModuleProgress(store, user, workspace, uri)
    if (uri === moduleUri) {
      expect(empty.progressDocument.uri).toBe(`${workspace}study-module-progress/${encodeURIComponent(uri).replace(/%/g, '_')}.ttl`)
    }
    await completeStudyModuleStep(store, user, empty, `${uri}#step-1`)

    const reloaded = await loadStudyModuleProgress(store, user, workspace, uri)
    expect(reloaded.completedSteps).toEqual([`${uri}#step-1`])
  })
})
