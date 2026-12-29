import { describe, expect, it, vi } from 'vitest'
import { LiveStore, sym } from 'rdflib'
import { completeStudyModuleStep, loadStudyModuleProgress } from './studyModuleProgress'

const user = sym('https://pod.example/profile/card#me')
const workspace = 'https://pod.example/Questionnaires/'
const moduleUri = `${workspace}study-modules/essay/index.ttl`

describe('Study Module progress', () => {
  it('saves and reloads a completed document step in the learner Pod', async () => {
    const store = new LiveStore(undefined)
    const fetcher = store.fetcher
    vi.spyOn(fetcher, 'webOperation').mockImplementation(async (method, uri, options) => {
      if (method === 'GET') return Object.assign(new Response(null, { status: 404 }), { responseText: undefined })
      expect(uri).toContain('study-module-progress')
      expect(options?.data).toContain('completedStep')
      return new Response(null, { status: 201 })
    })
    vi.spyOn(fetcher, '_fetch').mockResolvedValue(new Response(null, { status: 201 }))

    const empty = await loadStudyModuleProgress(store, user, workspace, moduleUri)
    const saved = await completeStudyModuleStep(store, user, empty, `${moduleUri}#step-1`)

    expect(saved.completedSteps).toEqual([`${moduleUri}#step-1`])
  })
})
