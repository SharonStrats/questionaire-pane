// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authn, solidLogicSingleton } from 'solid-logic'
import { sym } from 'rdflib'
import type { AccessChange } from './types'

const { findEffectiveAcl, planGrantContainerAndContents, applyPlan, sendQuestionnaireShareNotification } = vi.hoisted(() => ({
  findEffectiveAcl: vi.fn(),
  planGrantContainerAndContents: vi.fn(),
  applyPlan: vi.fn(),
  sendQuestionnaireShareNotification: vi.fn()
}))

vi.mock('../../../standalone/library', async importOriginal => ({
  ...await importOriginal<typeof import('../../../standalone/library')>(),
  sendQuestionnaireShareNotification
}))

vi.mock('solid-logic', async importOriginal => {
  const actual = await importOriginal<typeof import('solid-logic')>()
  return {
    ...actual,
    solidLogicSingleton: {
      ...actual.solidLogicSingleton,
      acl: { ...actual.solidLogicSingleton.acl, findEffectiveAcl, planGrantContainerAndContents, applyPlan }
    }
  }
})

import AccessControlModal from './AccessControlModal'

const folder = 'https://pod.example/quiz/published/v1/'
const agent = 'https://recipient.example/profile/card#me'
const change: AccessChange = { subject: { type: 'agent', iri: agent }, role: 'Viewer', label: 'Recipient' }

function authorization (accessTo: string[], defaults: string[]) {
  return { agent: [agent], agentGroup: [], agentClass: [], origin: [], mode: ['Read'], accessTo, default: defaults }
}

describe('questionnaire access changes', () => {
  beforeEach(() => {
    findEffectiveAcl.mockReset()
    planGrantContainerAndContents.mockReset()
    applyPlan.mockReset()
    sendQuestionnaireShareNotification.mockReset()
    sendQuestionnaireShareNotification.mockResolvedValue(undefined)
    planGrantContainerAndContents.mockResolvedValue({ target: `${folder}.acl`, deletes: [], inserts: [] })
    applyPlan.mockResolvedValue(undefined)
  })

  it('does not skip a folder-and-contents grant when the person only has folder access', async () => {
    findEffectiveAcl.mockResolvedValue({
      inherited: false,
      authorizations: [authorization([folder], [])]
    })
    const modal = new AccessControlModal()

    await expect(modal['removeSatisfiedAccessChanges'](folder, [change], 'folder+contents')).resolves.toEqual([change])
  })

  it('skips an existing grant only when it covers the requested scope', async () => {
    const modal = new AccessControlModal()
    findEffectiveAcl.mockResolvedValueOnce({
      inherited: false,
      authorizations: [authorization([folder], [folder])]
    }).mockResolvedValueOnce({
      inherited: true,
      authorizations: [authorization([], ['https://pod.example/quiz/'])]
    })

    await expect(modal['removeSatisfiedAccessChanges'](folder, [change], 'folder+contents')).resolves.toEqual([])
    await expect(modal['removeSatisfiedAccessChanges'](folder, [change], 'folder+contents')).resolves.toEqual([])
  })

  it('does not treat a container-only authorization as file access', async () => {
    const file = `${folder}index.ttl`
    findEffectiveAcl.mockResolvedValue({
      inherited: false,
      authorizations: [authorization([folder], [folder])]
    })

    await expect(new AccessControlModal()['removeSatisfiedAccessChanges'](file, [change], 'file')).resolves.toEqual([change])
  })

  it('silently skips an existing grant without sending a notification', async () => {
    findEffectiveAcl.mockResolvedValue({
      inherited: false,
      authorizations: [authorization([folder], [folder])]
    })
    const modal = new AccessControlModal()
    modal.resources = [{ uri: folder, type: 'questionnaire' }]

    await expect(modal['applyChangesToResources']([change], 'folder+contents', [{ uri: agent, label: 'Recipient' }])).resolves.toEqual([])
    expect(planGrantContainerAndContents).not.toHaveBeenCalled()
    expect(applyPlan).not.toHaveBeenCalled()
  })

  it('recognizes Viewer access within a grant that also has Append', async () => {
    findEffectiveAcl.mockResolvedValue({
      inherited: false,
      authorizations: [{ ...authorization([folder], [folder]), mode: ['Read', 'Append'] }]
    })
    const modal = new AccessControlModal()
    modal.resources = [{ uri: folder, type: 'questionnaire' }]

    await expect(modal['applyChangesToResources']([change], 'folder+contents', [{ uri: agent, label: 'Recipient' }])).resolves.toEqual([])
    expect(planGrantContainerAndContents).not.toHaveBeenCalled()
  })

  it('recognizes folder and contents access granted by separate authorizations', async () => {
    findEffectiveAcl.mockResolvedValue({
      inherited: false,
      authorizations: [authorization([folder], []), authorization([], [folder])]
    })
    const modal = new AccessControlModal()
    modal.resources = [{ uri: folder, type: 'questionnaire' }]

    await expect(modal['applyChangesToResources']([change], 'folder+contents', [{ uri: agent, label: 'Recipient' }])).resolves.toEqual([])
    expect(planGrantContainerAndContents).not.toHaveBeenCalled()
  })

  it('grants the published folder and contents even when the first folder uses a narrower scope', async () => {
    findEffectiveAcl.mockResolvedValueOnce({
      inherited: false,
      authorizations: [authorization([folder], [])]
    }).mockResolvedValueOnce({
      inherited: false,
      authorizations: [authorization([folder], [folder])]
    })
    const modal = new AccessControlModal()
    modal.resources = [{ uri: folder, notificationUri: `${folder}index.ttl#this`, type: 'questionnaire' }]

    await expect(modal['applyChangesToResources']([change], 'container', [])).resolves.toEqual([])
    expect(planGrantContainerAndContents).toHaveBeenCalledWith(folder, change.subject, ['Read'])
    expect(applyPlan).toHaveBeenCalledOnce()
  })

  it('uses the document URI for ACLs while keeping the questionnaire subject for notifications', () => {
    const modal = new AccessControlModal()
    const subject = `${folder}index.ttl#this`
    modal.resources = [{ uri: subject, type: 'questionnaire' }]

    expect(modal['getTargetResources']()).toEqual([{
      uri: `${folder}index.ttl`,
      notificationUri: subject,
      type: 'questionnaire'
    }])
  })

  it('reports ACL discovery failures per resource and continues the batch', async () => {
    const second = 'https://pod.example/quiz/published/v2/'
    findEffectiveAcl.mockRejectedValueOnce(new Error('ACL unavailable')).mockResolvedValueOnce({
      inherited: false,
      authorizations: [authorization([second], [second])]
    })
    const modal = new AccessControlModal()
    modal.resources = [
      { uri: folder, type: 'questionnaire', label: 'First quiz' },
      { uri: second, type: 'questionnaire', label: 'Second quiz' }
    ]

    const errors = await modal['applyChangesToResources']([change], 'folder+contents', [])
    expect(errors).toEqual([expect.objectContaining({
      targetUri: folder,
      label: 'First quiz: Access verification',
      message: 'ACL unavailable'
    })])
    expect(findEffectiveAcl).toHaveBeenCalledWith(second)
  })

  it('continues a bulk grant when the first quiz access settings cannot be loaded', async () => {
    const second = 'https://pod.example/other/published/v1/'
    findEffectiveAcl.mockRejectedValueOnce(new Error('ACL unavailable')).mockResolvedValueOnce({
      inherited: false,
      authorizations: [authorization([second], [second])]
    })
    const modal = new AccessControlModal()
    Object.defineProperty(modal, 'isConnected', { value: true })
    modal.resources = [
      { uri: folder, notificationUri: `${folder}index.ttl#this`, type: 'questionnaire', label: 'First quiz' },
      { uri: second, notificationUri: `${second}index.ttl#this`, type: 'questionnaire', label: 'Second quiz' }
    ]
    modal.subjectUri = folder
    modal['accessContextError'] = 'ACL unavailable'
    modal['pendingAccessGrants'] = [{ subjectType: 'agent', subjectValue: agent, label: 'Recipient', role: 'Viewer' }]
    modal['loadMergedAccessGrants'] = vi.fn().mockResolvedValue([])

    await modal['saveAccessChanges']('folder+contents')

    expect(findEffectiveAcl).toHaveBeenCalledWith(second)
    expect(modal['saveErrors']).toEqual([expect.objectContaining({
      label: 'First quiz: Access verification',
      message: 'ACL unavailable'
    })])
    expect(modal['retryAccessWork']).toHaveLength(1)
  })

  it('retries only failed resources and sends each successful notification once', async () => {
    const second = 'https://pod.example/other/published/v1/'
    const granted = new Set<string>()
    findEffectiveAcl.mockImplementation(async (uri: string) => ({
      inherited: false,
      authorizations: granted.has(uri) ? [authorization([uri], [uri])] : []
    }))
    planGrantContainerAndContents
      .mockRejectedValueOnce(new Error('ACL temporarily unavailable'))
      .mockImplementation(async (uri: string) => ({ target: uri, deletes: [], inserts: [] }))
    applyPlan.mockImplementation(async (plan: { target: string }) => { granted.add(plan.target) })
    const sender = sym('https://owner.example/profile/card#me')
    const currentUser = vi.spyOn(authn, 'currentUser').mockReturnValue(sender)
    const modal = new AccessControlModal()
    modal.store = solidLogicSingleton.store
    modal.resources = [
      { uri: folder, notificationUri: `${folder}index.ttl#this`, type: 'questionnaire', label: 'First quiz' },
      { uri: second, notificationUri: `${second}index.ttl#this`, type: 'questionnaire', label: 'Second quiz' }
    ]

    try {
      const errors = await modal['applyChangesToResources']([change], 'folder+contents', [{ uri: agent, label: 'Recipient' }])
      expect(errors).toEqual([expect.objectContaining({ label: 'First quiz: Recipient', action: 'grant' })])
      expect(sendQuestionnaireShareNotification).toHaveBeenCalledTimes(1)
      expect(sendQuestionnaireShareNotification.mock.calls[0][3].uri).toBe(`${second}index.ttl#this`)
      const retry = modal['retryAccessWork']
      expect(retry).toHaveLength(1)

      await expect(modal['applyChangesToResources']([], 'file', [], retry)).resolves.toEqual([])
      expect(planGrantContainerAndContents.mock.calls.map(call => call[0])).toEqual([folder, second, folder])
      expect(sendQuestionnaireShareNotification).toHaveBeenCalledTimes(2)
      expect(sendQuestionnaireShareNotification.mock.calls[1][3].uri).toBe(`${folder}index.ttl#this`)
      expect(modal['retryAccessWork']).toEqual([])
    } finally {
      currentUser.mockRestore()
    }
  })

  it('retains repeatedly failed grants for another retry without retrying notification failures', async () => {
    const second = 'https://pod.example/other/published/v1/'
    const granted = new Set<string>()
    findEffectiveAcl.mockImplementation(async (uri: string) => ({
      inherited: false,
      authorizations: granted.has(uri) ? [authorization([uri], [uri])] : []
    }))
    planGrantContainerAndContents
      .mockRejectedValueOnce(new Error('First failure'))
      .mockResolvedValueOnce({ target: second, deletes: [], inserts: [] })
      .mockRejectedValueOnce(new Error('Still unavailable'))
    applyPlan.mockImplementation(async (plan: { target: string }) => { granted.add(plan.target) })
    sendQuestionnaireShareNotification.mockRejectedValue(new Error('Inbox unavailable'))
    const currentUser = vi.spyOn(authn, 'currentUser').mockReturnValue(sym('https://owner.example/profile/card#me'))
    const modal = new AccessControlModal()
    modal.store = solidLogicSingleton.store
    modal.resources = [
      { uri: folder, notificationUri: `${folder}index.ttl#this`, type: 'questionnaire', label: 'First quiz' },
      { uri: second, notificationUri: `${second}index.ttl#this`, type: 'questionnaire', label: 'Second quiz' }
    ]

    try {
      const errors = await modal['applyChangesToResources']([change], 'folder+contents', [{ uri: agent, label: 'Recipient' }])
      expect(errors.map(error => error.action)).toEqual(['grant', 'notify'])
      modal['errors'] = errors
      modal['subjectUri'] = folder
      modal['loadMergedAccessGrants'] = vi.fn().mockResolvedValue([])
      await modal['retryFailedAccessChanges']()

      expect(modal['saveErrors']).toEqual(expect.arrayContaining([
        expect.objectContaining({ action: 'notify', label: 'Second quiz: Notification to Recipient' }),
        expect.objectContaining({ action: 'grant', label: 'First quiz: Recipient', message: 'Still unavailable' })
      ]))
      expect(modal['retryAccessWork']).toHaveLength(1)
      expect(sendQuestionnaireShareNotification).toHaveBeenCalledTimes(1)
    } finally {
      currentUser.mockRestore()
    }
  })

  it('does not notify when the saved grant still lacks contents access', async () => {
    findEffectiveAcl.mockResolvedValue({
      inherited: false,
      authorizations: [authorization([folder], [])]
    })
    const currentUser = vi.spyOn(authn, 'currentUser').mockReturnValue(sym('https://owner.example/profile/card#me'))
    const modal = new AccessControlModal()
    modal.store = solidLogicSingleton.store
    modal.resources = [{ uri: folder, notificationUri: `${folder}index.ttl#this`, type: 'questionnaire', label: 'Quiz' }]

    try {
      const errors = await modal['applyChangesToResources']([change], 'folder+contents', [{ uri: agent, label: 'Recipient' }])

      expect(errors).toEqual([expect.objectContaining({
        action: 'grant',
        scope: 'folder+contents',
        message: 'The requested access could not be confirmed after saving.'
      })])
      expect(modal['retryAccessWork']).toHaveLength(1)
      expect(sendQuestionnaireShareNotification).not.toHaveBeenCalled()

      findEffectiveAcl.mockResolvedValue({
        inherited: false,
        authorizations: [authorization([folder], [folder])]
      })
      await expect(modal['applyChangesToResources']([], 'file', [], modal['retryAccessWork'])).resolves.toEqual([])
      expect(planGrantContainerAndContents).toHaveBeenCalledTimes(1)
      expect(sendQuestionnaireShareNotification).toHaveBeenCalledTimes(1)
    } finally {
      currentUser.mockRestore()
    }
  })
})
