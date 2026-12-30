import { graph, literal, Namespace, st, sym, type NamedNode } from 'rdflib'
import { describe, expect, it, vi } from 'vitest'
import { disco } from '../namespaces'
import {
  crawlQuestionnaireContainers,
  discoverInboxSharedQuestionnaires,
  discoverInboxSharedStudyDecks,
  discoverInboxQuestionnaireAccessRequests,
  discoverSharedQuestionnaires,
  ensureQuestionnaireWorkspace,
  findQuestionnaireWorkspace,
  loadStoredQuestionnaireUris,
  loadStoredStudyDeckUris,
  loadQuestionnaireMetrics,
  loadResource,
  loadTypeIndexes,
  migrateQuestionnaireShareNotifications,
  ownPublishedQuestionnaires,
  questionnaireAccessContainerUri,
  publishedQuestionnaireForTake,
  questionnairesInWorkspace,
  refreshInboxDocuments,
  sendQuestionnaireAccessRequestNotification,
  sendQuestionnaireShareNotification,
  sendStudyDeckShareNotification,
  storeSharedQuestionnaire,
  storeSharedStudyDeck
} from './library'
import { questionairePredicates } from '../service/predicates'

const solid = (name: string) => sym(`http://www.w3.org/ns/solid/terms#${name}`)
const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')
const ldp = Namespace('http://www.w3.org/ns/ldp#')
const dct = Namespace('http://purl.org/dc/terms/')
const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')

describe('questionnaire access targets', () => {
  it('normalizes published snapshot subjects to their containing folder', () => {
    expect(questionnaireAccessContainerUri('https://pod.example/quiz/published/v2/index.ttl#this'))
      .toBe('https://pod.example/quiz/published/v2/')
    expect(questionnaireAccessContainerUri('https://pod.example/quiz/published/v2/index.ttl'))
      .toBe('https://pod.example/quiz/published/v2/')
    expect(questionnaireAccessContainerUri('https://pod.example/quiz/published/v2/'))
      .toBe('https://pod.example/quiz/published/v2/')
  })
})

describe('questionnaire workspace registration', () => {
  const pim = Namespace('http://www.w3.org/ns/pim/space#')

  it('writes the generic workspace registration without questionnaire-specific metadata', async () => {
    const store = graph() as any
    const me = sym('https://pod.example/profile/card#me')
    const preferences = sym('https://pod.example/settings/prefs.ttl')
    const storage = sym('https://pod.example/')
    const inserted: any[] = []
    store.add(st(me, pim('preferencesFile'), preferences, me.doc()))
    store.add(st(me, pim('storage'), storage, me.doc()))
    store.fetcher = {
      load: vi.fn().mockResolvedValue(undefined),
      _fetch: vi.fn().mockResolvedValue(new Response(null, { status: 201 }))
    }
    store.updater = {
      update: vi.fn(async (_deletions: unknown[], additions: any[]) => {
        inserted.push(...additions)
        additions.forEach(statement => store.add(statement))
      })
    }

    await expect(ensureQuestionnaireWorkspace(store, me)).resolves.toBe('https://pod.example/Questionnaires/')

    expect(inserted).toHaveLength(2)
    expect(inserted).toEqual(expect.arrayContaining([
      expect.objectContaining({ predicate: pim('workspace'), object: sym(`${preferences.uri}#questionnaires-workspace`) }),
      expect.objectContaining({ predicate: pim('uriPrefix'), object: literal('https://pod.example/Questionnaires/') })
    ]))
    expect(inserted.some(statement => statement.predicate.equals(rdf('type')))).toBe(false)
    expect(inserted.some(statement => statement.predicate.equals(dct('title')))).toBe(false)
  })

  it('reads legacy named-node prefixes and new literal prefixes by URI name', async () => {
    const me = sym('https://pod.example/profile/card#me')
    const preferences = sym('https://pod.example/settings/prefs.ttl')
    const store = graph() as any
    store.add(st(me, pim('preferencesFile'), preferences, me.doc()))
    store.add(st(me, pim('workspace'), sym(`${preferences.uri}#legacy`), preferences))
    store.add(st(sym(`${preferences.uri}#legacy`), pim('uriPrefix'), sym('https://pod.example/Questionnaires/'), preferences))
    store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

    await expect(findQuestionnaireWorkspace(store, me)).resolves.toBe('https://pod.example/Questionnaires/')

    const newStore = graph() as any
    newStore.add(st(me, pim('preferencesFile'), preferences, me.doc()))
    newStore.add(st(me, pim('workspace'), sym(`${preferences.uri}#new`), preferences))
    newStore.add(st(sym(`${preferences.uri}#new`), pim('uriPrefix'), literal('https://pod.example/Questionnaires/'), preferences))
    newStore.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

    await expect(findQuestionnaireWorkspace(newStore, me)).resolves.toBe('https://pod.example/Questionnaires/')
  })
})

describe('type-index questionnaire registrations', () => {
  it('discovers access requests concurrently and ignores an unavailable notification', async () => {
    const store = graph() as any
    const me = sym('https://recipient.example/profile/card#me')
    const inbox = sym('https://recipient.example/inbox/')
    const good = sym('https://recipient.example/inbox/access-good')
    const unavailable = sym('https://recipient.example/inbox/access-unavailable')
    const requester = sym('https://requester.example/profile/card#me')
    store.add(me, ldp('inbox'), inbox, me.doc())
    store.add(inbox, ldp('contains'), good, inbox.doc())
    store.add(inbox, ldp('contains'), unavailable, inbox.doc())
    store.add(good, rdf('type'), quiz('QuestionnaireAccessRequest'), good.doc())
    store.add(good, quiz('requestedBy'), requester, good.doc())
    store.add(good, quiz('resourceKey'), literal('science'), good.doc())
    store.add(good, dct('created'), literal('2026-01-02T00:00:00Z'), good.doc())
    let releaseGood!: () => void
    const goodLoad = new Promise<void>(resolve => { releaseGood = resolve })
    const loadedNotifications: string[] = []
    store.fetcher = {
      load: vi.fn(async (resource: { uri: string }) => {
        if (resource.uri === unavailable.doc().uri) throw new Error('unavailable')
        if (resource.uri === good.doc().uri) {
          loadedNotifications.push(resource.uri)
          await goodLoad
        }
      })
    }

    const result = discoverInboxQuestionnaireAccessRequests(store, me)
    await vi.waitFor(() => expect(loadedNotifications).toContain(good.doc().uri))
    releaseGood()

    await expect(result).resolves.toEqual([expect.objectContaining({
      uri: good.uri,
      requesterWebId: requester.uri,
      resourceKey: 'science'
    })])
    expect(loadedNotifications).toHaveLength(1)
  })

  it('force-refreshes each inbox document once so acknowledgements are current', async () => {
    const store = graph() as any
    const me = sym('https://pod.example/profile/card#me')
    const inbox = sym('https://pod.example/inbox/')
    const notifications = [sym('https://pod.example/inbox/a.ttl'), sym('https://pod.example/inbox/b.ttl')]
    store.add(me, ldp('inbox'), inbox, me.doc())
    notifications.forEach(notification => store.add(inbox, ldp('contains'), notification, inbox.doc()))
    store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

    await refreshInboxDocuments(store, me)

    const loaded = store.fetcher.load.mock.calls.map(([doc, options]: [NamedNode, object]) => [doc.uri, options])
    expect(loaded).toEqual([me.doc(), inbox.doc(), ...notifications].map(doc =>
      [doc.uri, { force: true, clearPreviousData: true }]))
  })

  it('deduplicates concurrent resource reads without sharing across fetchers', async () => {
    const store = graph() as any
    const resource = sym('https://pod.example/profile/card')
    let resolveFirst!: () => void
    const firstFetcher = { load: vi.fn(() => new Promise<void>(resolve => { resolveFirst = resolve })) }
    store.fetcher = firstFetcher

    const first = loadResource(store, resource)
    const second = loadResource(store, resource)
    expect(firstFetcher.load).toHaveBeenCalledTimes(1)

    const secondFetcher = { load: vi.fn().mockResolvedValue(undefined) }
    store.fetcher = secondFetcher
    const accountScoped = loadResource(store, resource)
    expect(secondFetcher.load).toHaveBeenCalledTimes(1)

    resolveFirst()
    await Promise.all([first, second, accountScoped])
  })

  it('counts questionnaire questions without loading every question document', async () => {
    const store = graph() as any
    const subject = sym('https://pod.example/questionnaires/science/index.ttl#this')
    const firstQuestion = sym('https://pod.example/questionnaires/science/questions/1.ttl#this')
    const secondQuestion = sym('https://pod.example/questionnaires/science/questions/2.ttl#this')
    store.add(st(subject, questionairePredicates.questionnaire.question, firstQuestion, subject.doc()))
    store.add(st(subject, questionairePredicates.questionnaire.question, secondQuestion, subject.doc()))
    store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

    await expect(loadQuestionnaireMetrics(store, subject)).resolves.toEqual({ questionCount: 2 })
    expect(store.fetcher.load).toHaveBeenCalledWith(subject.doc())
    expect(store.fetcher.load).not.toHaveBeenCalledWith(firstQuestion.doc())
    expect(store.fetcher.load).not.toHaveBeenCalledWith(secondQuestion.doc())
  })

  it('reports registrations independently for public and private indexes', async () => {
    const store = graph() as any
    const me = sym('https://pod.example/profile/card#me')
    const profile = me.doc()
    const publicIndex = sym('https://pod.example/settings/public.ttl')
    const privateIndex = sym('https://pod.example/settings/private.ttl')
    const publicSubject = sym('https://pod.example/public/index.ttl#this')
    const bothSubject = sym('https://pod.example/both/index.ttl#this')
    const registration = (index: ReturnType<typeof sym>, subject: ReturnType<typeof sym>, name: string) => {
      const node = sym(`${index.uri}#${name}`)
      store.add(st(node, rdf('type'), solid('TypeRegistration'), index))
      store.add(st(node, solid('forClass'), disco('Questionnaire'), index))
      store.add(st(node, solid('instance'), subject, index))
    }
    store.add(st(me, solid('publicTypeIndex'), publicIndex, profile))
    store.add(st(me, solid('privateTypeIndex'), privateIndex, profile))
    registration(publicIndex, publicSubject, 'public')
    registration(publicIndex, bothSubject, 'both-public')
    registration(privateIndex, bothSubject, 'both-private')
    store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

    await expect(loadTypeIndexes(store, me)).resolves.toEqual(new Map([
      [publicSubject.uri, { public: true, private: false }],
      [bothSubject.uri, { public: true, private: true }]
    ]))
  })
})

describe('questionnaire Pod crawling', () => {
  it('finds workspace questionnaires without Type Index registrations', async () => {
    const store = graph() as any
    const workspace = sym('https://pod.example/Questionnaires/')
    const nestedFolder = sym('https://pod.example/Questionnaires/Personal/')
    const nestedIndex = sym('https://pod.example/Questionnaires/Personal/index.ttl')
    const questionnaire = sym('https://pod.example/Questionnaires/Personal/index.ttl#this')

    store.add(st(workspace, ldp('contains'), nestedFolder, workspace.doc()))
    store.add(st(nestedFolder, ldp('contains'), nestedIndex, nestedFolder.doc()))
    store.add(st(questionnaire, rdf('type'), disco('Questionnaire'), questionnaire.doc()))
    store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

    await expect(questionnairesInWorkspace(store, workspace.uri)).resolves.toEqual([questionnaire])
  })

  describe('shared study-card decks', () => {
    const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')

    it('discovers shared deck notifications and reads their deck metadata', async () => {
      const store = graph() as any
      const me = sym('https://recipient.example/profile/card#me')
      const inbox = sym('https://recipient.example/inbox/')
      const notification = sym('https://recipient.example/inbox/deck-share')
      const deckDocument = sym('https://sender.example/study-decks/biology/index.ttl')
      const deck = sym(`${deckDocument.uri}#deck`)
      const sender = sym('https://sender.example/profile/card#me')
      store.add(st(me, ldp('inbox'), inbox, me.doc()))
      store.add(st(inbox, ldp('contains'), notification, inbox.doc()))
      store.add(st(notification, rdf('type'), quiz('StudyDeckShare'), notification.doc()))
      store.add(st(notification, quiz('sharedStudyDeck'), deckDocument, notification.doc()))
      store.add(st(notification, quiz('sharedBy'), sender, notification.doc()))
      store.add(st(deck, quiz('name'), literal('Biology'), deckDocument))
      store.add(st(deck, quiz('studyCard'), sym(`${deckDocument.uri}#card-1`), deckDocument))
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

      await expect(discoverInboxSharedStudyDecks(store, me)).resolves.toMatchObject([{
        uri: deckDocument.uri,
        title: 'Biology',
        cardCount: 1,
        notification,
        notificationId: notification.uri,
        read: false,
        sharedBy: { uri: sender.uri, label: 'profile' }
      }])
    })

    it('keeps a shared deck notification visible when access to the deck is revoked', async () => {
      const store = graph() as any
      const me = sym('https://recipient.example/profile/card#me')
      const inbox = sym('https://recipient.example/inbox/')
      const notification = sym('https://recipient.example/inbox/deck-share')
      const deck = sym('https://sender.example/study-decks/private/index.ttl')
      store.add(st(me, ldp('inbox'), inbox, me.doc()))
      store.add(st(inbox, ldp('contains'), notification, inbox.doc()))
      store.add(st(notification, rdf('type'), quiz('StudyDeckShare'), notification.doc()))
      store.add(st(notification, quiz('sharedStudyDeck'), deck, notification.doc()))
      store.fetcher = {
        load: vi.fn(async (resource: { uri?: string }) => {
          if (resource.uri === deck.uri) throw new Error('403 Forbidden')
          return new Response('', { status: 200 })
        })
      }

      const entries = await discoverInboxSharedStudyDecks(store, me)

      expect(entries).toHaveLength(1)
      expect(entries[0].unavailableReason).toContain('no longer available')
      expect(entries[0].cardCount).toBe(0)
    })

    it('stores the original deck URI in the recipient-owned learning library', async () => {
      const store = graph() as any
      const me = sym('https://recipient.example/profile/card#me')
      const workspace = 'https://recipient.example/Questionnaires/'
      const deck = sym('https://sender.example/study-decks/biology/index.ttl')
      const update = vi.fn().mockResolvedValue(undefined)
      const webOperation = vi.fn().mockResolvedValue(new Response('', { status: 201 }))
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined), webOperation }
      store.updater = { update }

      await storeSharedStudyDeck(store, me, workspace, {
        uri: deck.uri,
        title: 'Biology',
        cardCount: 1,
        notification: sym('https://recipient.example/inbox/share'),
        sharedBy: { uri: 'https://sender.example/profile/card#me', label: 'Sender' }
      })

      expect(webOperation).toHaveBeenCalledWith(
        'PUT',
        `${workspace}learning-library.ttl`,
        expect.objectContaining({ headers: { 'If-None-Match': '*' } })
      )
      expect(update.mock.calls[0][1]).toEqual(expect.arrayContaining([
        expect.objectContaining({ predicate: quiz('sharedStudyDeck'), object: deck })
      ]))
      store.add(st(sym(`${workspace}learning-library.ttl#saved`), quiz('sharedStudyDeck'), deck, sym(`${workspace}learning-library.ttl`)))
      await expect(loadStoredStudyDeckUris(store, workspace)).resolves.toEqual(new Set([deck.uri]))
    })

    it('posts a typed study-deck inbox notification and surfaces failed delivery', async () => {
      const store = graph() as any
      const sender = sym('https://sender.example/profile/card#me')
      const recipient = sym('https://recipient.example/profile/card#me')
      const deck = sym('https://sender.example/study-decks/biology/index.ttl')
      const inbox = sym('https://recipient.example/inbox/')
      const webOperation = vi.fn().mockResolvedValue(new Response('', { status: 201 }))
      store.add(st(recipient, ldp('inbox'), inbox, recipient.doc()))
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined), webOperation }

      await sendStudyDeckShareNotification(store, sender, recipient, deck)
      expect(webOperation.mock.calls[0][2].data).toContain('quiz:StudyDeckShare')
      expect(webOperation.mock.calls[0][2].data).toContain(deck.uri)
      expect(webOperation.mock.calls[0][2].data).toContain('quiz:notificationId')
      expect(webOperation.mock.calls[0][2].data).toContain('quiz:notificationVersion 1')
      expect(webOperation.mock.calls[0][2].data).toContain('quiz:read false')
      webOperation.mockResolvedValueOnce(new Response('', { status: 403 }))
      await expect(sendStudyDeckShareNotification(store, sender, recipient, deck))
        .rejects.toThrow('HTTP 403')
    })
  })

  it('finds nested questionnaires without crawling internal folders of a known questionnaire', async () => {
    const store = graph() as any
    const workspace = sym('https://pod.example/Questionnaires/')
    const rootQuestionnaire = sym('https://pod.example/Questionnaires/index.ttl#this')
    const nestedFolder = sym('https://pod.example/Questionnaires/Personal/')
    const nestedQuestionnaire = sym('https://pod.example/Questionnaires/Personal/index.ttl#this')
    const themesFolder = sym('https://pod.example/Questionnaires/Themes/')

    store.add(st(workspace, ldp('contains'), nestedFolder, workspace.doc()))
    store.add(st(workspace, ldp('contains'), themesFolder, workspace.doc()))
    store.add(st(workspace, ldp('contains'), sym('https://pod.example/Questionnaires/index.ttl'), workspace.doc()))
    store.add(st(nestedFolder, ldp('contains'), sym('https://pod.example/Questionnaires/Personal/index.ttl'), nestedFolder.doc()))
    store.add(st(rootQuestionnaire, rdf('type'), disco('Questionnaire'), rootQuestionnaire.doc()))
    store.add(st(nestedQuestionnaire, rdf('type'), disco('Questionnaire'), nestedQuestionnaire.doc()))
    const internalFolders = ['draft/', 'images/', 'published/'].map(path => sym(workspace.uri + path))
    for (const folder of internalFolders) store.add(st(workspace, ldp('contains'), folder, workspace.doc()))
    store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

    await expect(questionnairesInWorkspace(store, workspace.uri)).resolves.toEqual([
      rootQuestionnaire,
      nestedQuestionnaire
    ])
    for (const folder of internalFolders) {
      expect(store.fetcher.load).not.toHaveBeenCalledWith(folder)
    }
    expect(store.fetcher.load).not.toHaveBeenCalledWith(sym(`${themesFolder.uri}index.ttl#this`))
  })

  describe('saved questionnaire registry', () => {
    it('returns the saved questionnaire targets from the registry file', async () => {
      const store = graph() as any
      const registry = sym('https://pod.example/Questionnaires/shared-questionnaires.ttl')
      const item = sym(`${registry.uri}#saved-quiz`)
      const questionnaire = sym('https://friend.example/quiz/published/index.ttl#this')
      const predicate = sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#sharedQuestionnaire')
      store.add(st(item, predicate, questionnaire, registry.doc()))
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

      await expect(loadStoredQuestionnaireUris(store, 'https://pod.example/Questionnaires/'))
        .resolves.toEqual(new Set([questionnaire.uri]))
    })

    it('treats a missing registry as empty but surfaces other fetch failures', async () => {
      const store = graph() as any
      store.fetcher = { load: vi.fn().mockRejectedValue(Object.assign(new Error('Fetch failed'), { status: 404 })) }
      await expect(loadStoredQuestionnaireUris(store, 'https://pod.example/Questionnaires/'))
        .resolves.toEqual(new Set())

      const forbiddenStore = graph() as any
      forbiddenStore.fetcher = { load: vi.fn().mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 })) }
      await expect(loadStoredQuestionnaireUris(forbiddenStore, 'https://pod.example/Questionnaires/'))
        .rejects.toThrow('Forbidden')
    })

    it('keeps legacy saved quizzes when the optional learning library cannot be fetched', async () => {
      const store = graph() as any
      const registry = sym('https://pod.example/Questionnaires/shared-questionnaires.ttl')
      const item = sym(`${registry.uri}#saved-quiz`)
      const questionnaire = sym('https://friend.example/quiz/published/index.ttl#this')
      store.add(st(item, quiz('sharedQuestionnaire'), questionnaire, registry.doc()))
      store.fetcher = {
        load: vi.fn(async (document: NamedNode) => {
          if (document.uri.endsWith('learning-library.ttl')) throw new Error('Failed to fetch')
        })
      }

      await expect(loadStoredQuestionnaireUris(store, 'https://pod.example/Questionnaires/'))
        .resolves.toEqual(new Set([questionnaire.uri]))
    })

    it('saves new questionnaire references to the shared learning library', async () => {
      const store = graph() as any
      const me = sym('https://pod.example/profile/card#me')
      const subject = sym('https://friend.example/quiz/published/index.ttl#this')
      const webOperation = vi.fn().mockResolvedValue(new Response('', { status: 201 }))
      const update = vi.fn().mockResolvedValue(undefined)
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined), webOperation }
      store.updater = { update }

      await storeSharedQuestionnaire(store, me, 'https://pod.example/Questionnaires/', {
        subject,
        title: 'Quiz',
        description: '',
        kind: 'quiz',
        questionCount: 1,
        indexes: { public: false, private: false },
        sharedBy: { uri: 'https://friend.example/profile/card#me', label: 'Friend' }
      })

      expect(webOperation).toHaveBeenCalledWith(
        'PUT',
        'https://pod.example/Questionnaires/learning-library.ttl',
        expect.objectContaining({ headers: { 'If-None-Match': '*' } })
      )
      expect(update.mock.calls[0][1]).toEqual(expect.arrayContaining([
        expect.objectContaining({ predicate: sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#sharedQuestionnaire'), object: subject })
      ]))
    })
  })

  describe('questionnaire share notifications', () => {
    it('only exposes an inbox share after resolving its published questionnaire', async () => {
      const store = graph() as any
      const me = sym('https://recipient.example/profile/card#me')
      const inbox = sym('https://recipient.example/inbox/')
      const notification = sym('https://recipient.example/inbox/share-1')
      const duplicateNotification = sym('https://recipient.example/inbox/share-2')
      const draft = sym('https://sender.example/questionnaires/example/index.ttl#this')
      const published = sym('https://sender.example/questionnaires/example/published/1/index.ttl#this')
      const sender = sym('https://sender.example/profile/card#me')
      const quizType = sym('https://schema.org/Quiz')
      const status = sym('https://schema.org/creativeWorkStatus')
      const hasVersion = sym('http://purl.org/dc/terms/hasVersion')

      store.add(st(me, ldp('inbox'), inbox, me.doc()))
      store.add(st(inbox, ldp('contains'), notification, inbox.doc()))
      store.add(st(inbox, ldp('contains'), duplicateNotification, inbox.doc()))
      store.add(st(notification, rdf('type'), sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#QuestionnaireShare'), notification.doc()))
      store.add(st(notification, sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#sharedQuestionnaire'), draft, notification.doc()))
      store.add(st(notification, sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#sharedBy'), sender, notification.doc()))
      store.add(st(notification, sym('http://purl.org/dc/terms/created'), literal('2026-11-13T08:00:00.000Z'), notification.doc()))
      store.add(st(duplicateNotification, rdf('type'), sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#QuestionnaireShare'), duplicateNotification.doc()))
      store.add(st(duplicateNotification, sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#sharedQuestionnaire'), draft, duplicateNotification.doc()))
      store.add(st(duplicateNotification, sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#sharedBy'), sender, duplicateNotification.doc()))
      store.add(st(duplicateNotification, sym('http://purl.org/dc/terms/created'), literal('2026-11-13T09:00:00.000Z'), duplicateNotification.doc()))
      store.add(st(draft, hasVersion, published, draft.doc()))
      store.add(st(published, rdf('type'), quizType, published.doc()))
      store.add(st(published, status, literal('Published'), published.doc()))
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

      const entries = await discoverInboxSharedQuestionnaires(store, me)

      expect(entries).toHaveLength(1)
      expect(entries[0].subject).toEqual(published)
      expect(entries[0].notification).toEqual(duplicateNotification)
    })

    it('keeps a share visible when its published questionnaire can no longer be loaded', async () => {
      const store = graph() as any
      const me = sym('https://recipient.example/profile/card#me')
      const inbox = sym('https://recipient.example/inbox/')
      const notification = sym('https://recipient.example/inbox/revoked-share')
      const published = sym('https://sender.example/questionnaires/example/published/1/index.ttl#this')
      const sender = sym('https://sender.example/profile/card#me')
      store.add(st(me, ldp('inbox'), inbox, me.doc()))
      store.add(st(inbox, ldp('contains'), notification, inbox.doc()))
      store.add(st(notification, rdf('type'), quiz('QuestionnaireShare'), notification.doc()))
      store.add(st(notification, quiz('sharedQuestionnaire'), published, notification.doc()))
      store.add(st(notification, quiz('sharedBy'), sender, notification.doc()))
      store.fetcher = {
        load: vi.fn(async (resource: { uri?: string }) => {
          if (resource.uri === published.doc().uri) throw Object.assign(new Error('403 Forbidden'), { status: 403 })
          return new Response('', { status: 200 })
        })
      }

      const entries = await discoverInboxSharedQuestionnaires(store, me)

      expect(entries).toHaveLength(1)
      expect(entries[0].unavailableReason).toContain('do not have access')
      expect(entries[0].notification).toEqual(notification)
    })

    it('identifies an old notification for an unpublished draft', async () => {
      const store = graph() as any
      const me = sym('https://recipient.example/profile/card#me')
      const inbox = sym('https://recipient.example/inbox/')
      const notification = sym('https://recipient.example/inbox/draft-share')
      const draft = sym('https://sender.example/questionnaires/draft/index.ttl#this')
      store.add(st(me, ldp('inbox'), inbox, me.doc()))
      store.add(st(inbox, ldp('contains'), notification, inbox.doc()))
      store.add(st(notification, rdf('type'), quiz('QuestionnaireShare'), notification.doc()))
      store.add(st(notification, quiz('sharedQuestionnaire'), draft, notification.doc()))
      store.add(st(draft, sym('https://schema.org/creativeWorkStatus'), literal('Draft'), draft.doc()))
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

      const entries = await discoverInboxSharedQuestionnaires(store, me)

      expect(entries).toHaveLength(1)
      expect(entries[0].unavailableReason).toContain('has not been published')
      expect(entries[0].notification).toEqual(notification)
    })

    it('reports denied access to a published version of an older share', async () => {
      const store = graph() as any
      const me = sym('https://recipient.example/profile/card#me')
      const inbox = sym('https://recipient.example/inbox/')
      const notification = sym('https://recipient.example/inbox/share')
      const questionnaire = sym('https://sender.example/questionnaires/example/index.ttl#this')
      const published = sym('https://sender.example/questionnaires/example/published/v1/index.ttl#this')
      store.add(st(me, ldp('inbox'), inbox, me.doc()))
      store.add(st(inbox, ldp('contains'), notification, inbox.doc()))
      store.add(st(notification, rdf('type'), quiz('QuestionnaireShare'), notification.doc()))
      store.add(st(notification, quiz('sharedQuestionnaire'), questionnaire, notification.doc()))
      store.add(st(questionnaire, sym('http://purl.org/dc/terms/hasVersion'), published, questionnaire.doc()))
      store.fetcher = {
        load: vi.fn(async (resource: { uri?: string }) => {
          if (resource.uri === published.doc().uri) throw Object.assign(new Error('Forbidden'), { response: { status: 403 } })
        })
      }

      const entries = await discoverInboxSharedQuestionnaires(store, me)

      expect(entries).toHaveLength(1)
      expect(entries[0].unavailableReason).toContain('do not have access to the published quiz')
    })

    it.each([
      [{ status: 404 }, 'could not be found'],
      [{}, 'Refresh the inbox to try again']
    ])('distinguishes missing and temporarily unreadable shares', async (failure, message) => {
      const store = graph() as any
      const me = sym('https://recipient.example/profile/card#me')
      const inbox = sym('https://recipient.example/inbox/')
      const notification = sym('https://recipient.example/inbox/share')
      const published = sym('https://sender.example/questionnaires/example/published/v1/index.ttl#this')
      store.add(st(me, ldp('inbox'), inbox, me.doc()))
      store.add(st(inbox, ldp('contains'), notification, inbox.doc()))
      store.add(st(notification, rdf('type'), quiz('QuestionnaireShare'), notification.doc()))
      store.add(st(notification, quiz('sharedQuestionnaire'), published, notification.doc()))
      store.fetcher = {
        load: vi.fn(async (resource: { uri?: string }) => {
          if (resource.uri === published.doc().uri) throw Object.assign(new Error('Load failed'), failure)
        })
      }

      const entries = await discoverInboxSharedQuestionnaires(store, me)

      expect(entries[0].unavailableReason).toContain(message)
    })

    it('posts an access-request notification to the configured administrator inbox', async () => {
      const store = graph() as any
      const sender = sym('https://sender.example/profile/card#me')
      const recipient = sym('https://recipient.example/profile/card#me')
      const inbox = sym('https://recipient.example/inbox/')
      const webOperation = vi.fn().mockResolvedValue(new Response('', { status: 201 }))

      store.add(st(recipient, ldp('inbox'), inbox, recipient.doc()))
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined), webOperation }

      await sendQuestionnaireAccessRequestNotification(
        store,
        sender,
        recipient,
        'grade-9-chemistry',
        'Grade 9 Chemistry Quizzes'
      )

      expect(webOperation).toHaveBeenCalledWith('POST', inbox.uri, expect.objectContaining({
        contentType: 'text/turtle',
        data: expect.stringContaining('quiz:QuestionnaireAccessRequest')
      }))
      expect(webOperation.mock.calls[0][2].data).toContain(sender.uri)
      expect(webOperation.mock.calls[0][2].data).toContain('Grade 9 Chemistry Quizzes')
    })

    it('posts a Turtle share record to the recipient inbox', async () => {
      const store = graph() as any
      const sender = sym('https://sender.example/profile/card#me')
      const recipient = sym('https://recipient.example/profile/card#me')
      const questionnaire = sym('https://sender.example/questionnaires/published/index.ttl#this')
      const inbox = sym('https://recipient.example/inbox/')
      const webOperation = vi.fn().mockResolvedValue(new Response('', { status: 201 }))

      store.add(st(recipient, ldp('inbox'), inbox, recipient.doc()))
      store.fetcher = {
        load: vi.fn().mockResolvedValue(undefined),
        webOperation
      }

      await sendQuestionnaireShareNotification(store, sender, recipient, questionnaire, 'Grade 9 Chemistry')

      expect(webOperation).toHaveBeenCalledWith('POST', inbox.uri, expect.objectContaining({
        contentType: 'text/turtle',
        data: expect.stringContaining('quiz:QuestionnaireShare')
      }))
      expect(webOperation.mock.calls[0][2].data).toContain(questionnaire.uri)
      expect(webOperation.mock.calls[0][2].data).toContain(sender.uri)
      expect(webOperation.mock.calls[0][2].data).toContain('dct:title "Grade 9 Chemistry"')
      expect(webOperation.mock.calls[0][2].data).toContain('quiz:notificationId')
      expect(webOperation.mock.calls[0][2].data).toContain('quiz:notificationVersion 1')
      expect(webOperation.mock.calls[0][2].data).toContain('quiz:read false')
    })

    it('sends one migration notification per recipient WebID', async () => {
      const store = graph() as any
      const sender = sym('https://sender.example/profile/card#me')
      const recipient = sym('https://recipient.example/profile/card#me')
      const questionnaire = sym('https://sender.example/questionnaires/published/index.ttl#this')
      const inbox = sym('https://recipient.example/inbox/')
      const webOperation = vi.fn().mockResolvedValue(new Response('', { status: 201 }))

      store.add(st(recipient, ldp('inbox'), inbox, recipient.doc()))
      store.fetcher = {
        load: vi.fn().mockResolvedValue(undefined),
        webOperation
      }

      const result = await migrateQuestionnaireShareNotifications(
        store,
        sender,
        [recipient, recipient],
        [{ subject: questionnaire, title: 'Grade 9 Chemistry' } as any]
      )

      expect(result).toEqual({ sent: 1, skipped: 0, failed: [] })
      expect(webOperation).toHaveBeenCalledTimes(1)
    })

    it('surfaces failed questionnaire notification delivery', async () => {
      const store = graph() as any
      const sender = sym('https://sender.example/profile/card#me')
      const recipient = sym('https://recipient.example/profile/card#me')
      const questionnaire = sym('https://sender.example/questionnaires/published/index.ttl#this')
      const inbox = sym('https://recipient.example/inbox/')
      const webOperation = vi.fn().mockResolvedValue(new Response('', { status: 403 }))

      store.add(st(recipient, ldp('inbox'), inbox, recipient.doc()))
      store.fetcher = {
        load: vi.fn().mockResolvedValue(undefined),
        webOperation
      }

      await expect(sendQuestionnaireShareNotification(store, sender, recipient, questionnaire))
        .rejects.toThrow('Unable to send questionnaire notification: HTTP 403')
    })

    it('fails explicitly when the recipient has no advertised inbox', async () => {
      const store = graph() as any
      const sender = sym('https://sender.example/profile/card#me')
      const recipient = sym('https://recipient.example/profile/card#me')
      const questionnaire = sym('https://sender.example/questionnaires/published/index.ttl#this')
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

      await expect(sendQuestionnaireShareNotification(store, sender, recipient, questionnaire))
        .rejects.toThrow('does not advertise an inbox')
    })
  })

  it('uses the available workers for subfolders discovered from a single root', async () => {
    const root = 'https://pod.example/quizzes/'
    const children = ['a/', 'b/', 'c/'].map(path => root + path)
    let release!: () => void
    const pending = new Promise<void>(resolve => { release = resolve })
    const read = vi.fn(async (url: string) => {
      if (url === root) return { children }
      await pending
      return { children: [] }
    })
    const scan = crawlQuestionnaireContainers([root], read, () => {}, { concurrency: 2 })
    try {
      await vi.waitFor(() => {
        expect(read.mock.calls.map(([url]) => url)).toEqual([root, ...children.slice(0, 2)])
      })
    } finally {
      release()
      await scan
    }
    expect(read).toHaveBeenLastCalledWith(children[2])
  })

  it('avoids cycles and stops at the container limit while reporting discoveries', async () => {
    const discovered: string[] = []
    const result = await crawlQuestionnaireContainers(
      ['https://pod.example/a/'],
      async url => ({
        children: url.endsWith('/a/') ? ['https://pod.example/b/'] : ['https://pod.example/a/', 'https://pod.example/c/'],
        questionnaire: url.endsWith('/b/') ? sym('https://pod.example/b/index.ttl#this') : undefined
      }),
      subject => discovered.push(subject.uri),
      { maxContainers: 2, concurrency: 1, timeoutMs: 100 }
    )

    expect(discovered).toEqual(['https://pod.example/b/index.ttl#this'])
    expect(result.scanned).toBe(2)
    expect(result.warnings).toContain('Stopped after 2 containers; results may be incomplete.')
  })

  describe('shared questionnaire discovery', () => {
    it('uses only known people public Type Index registrations for questionnaires', async () => {
      const store = graph() as any
      const alice = sym('https://alice.example/profile/card#me')
      const publicIndex = sym('https://alice.example/settings/public.ttl')
      const privateIndex = sym('https://alice.example/settings/private.ttl')
      const publicQuestionnaire = sym('https://alice.example/questionnaires/public/index.ttl#this')
      const privateQuestionnaire = sym('https://alice.example/questionnaires/private/index.ttl#this')
      const otherResource = sym('https://alice.example/notes/index.ttl#this')
      const registration = (index: ReturnType<typeof sym>, instance: ReturnType<typeof sym>, klass: any, name: string) => {
        const node = sym(`${index.uri}#${name}`)
        store.add(st(node, rdf('type'), solid('TypeRegistration'), index))
        store.add(st(node, solid('forClass'), klass, index))
        store.add(st(node, solid('instance'), instance, index))
      }

      store.add(st(alice, solid('publicTypeIndex'), publicIndex, alice.doc()))
      store.add(st(alice, solid('privateTypeIndex'), privateIndex, alice.doc()))
      registration(publicIndex, publicQuestionnaire, disco('Questionnaire'), 'public-questionnaire')
      registration(privateIndex, privateQuestionnaire, disco('Questionnaire'), 'private-questionnaire')
      registration(publicIndex, otherResource, disco('Note'), 'public-note')
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

      const results = await discoverSharedQuestionnaires(store, [
        { kind: 'person', uri: alice.uri, label: 'Alice' },
        { kind: 'group', uri: 'https://alice.example/groups/team#us', label: 'Team' }
      ])

      expect(results.map(result => result.subject.uri)).toEqual([publicQuestionnaire.uri])
      expect(results[0].sharedBy).toEqual({ uri: alice.uri, label: 'Alice' })
      expect(store.fetcher.load).not.toHaveBeenCalledWith(privateIndex.doc())
    })

    it('opens the latest published version of a registered questionnaire in Take', async () => {
      const store = graph() as any
      const questionnaire = sym('https://alice.example/questionnaires/shared/index.ttl#this')
      const oldVersion = sym('https://alice.example/questionnaires/shared/published/old/index.ttl#this')
      const latestVersion = sym('https://alice.example/questionnaires/shared/published/latest/index.ttl#this')
      const status = sym('https://schema.org/creativeWorkStatus')
      const quiz = sym('https://schema.org/Quiz')

      store.add(st(questionnaire, sym('http://purl.org/dc/terms/hasVersion'), oldVersion, questionnaire.doc()))
      store.add(st(questionnaire, sym('http://purl.org/dc/terms/hasVersion'), latestVersion, questionnaire.doc()))
      for (const [version, created] of [[oldVersion, '2026-01-01T00:00:00.000Z'], [latestVersion, '2026-02-01T00:00:00.000Z']] as const) {
        store.add(st(version, rdf('type'), quiz, version.doc()))
        store.add(st(version, status, literal('Published'), version.doc()))
        store.add(st(version, sym('http://purl.org/dc/terms/created'), literal(created), version.doc()))
      }
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

      await expect(publishedQuestionnaireForTake(store, questionnaire)).resolves.toEqual(latestVersion)
    })

    it('uses an accessible published version instead of a denied cached version', async () => {
      const store = graph() as any
      const questionnaire = sym('https://alice.example/questionnaires/shared/index.ttl#this')
      const accessible = sym('https://alice.example/questionnaires/shared/published/v1/index.ttl#this')
      const denied = sym('https://alice.example/questionnaires/shared/published/v2/index.ttl#this')
      const hasVersion = sym('http://purl.org/dc/terms/hasVersion')
      const created = sym('http://purl.org/dc/terms/created')
      for (const [version, date] of [[accessible, '2026-01-01'], [denied, '2026-02-01']] as const) {
        store.add(st(questionnaire, hasVersion, version, questionnaire.doc()))
        store.add(st(version, rdf('type'), sym('https://schema.org/Quiz'), version.doc()))
        store.add(st(version, sym('https://schema.org/creativeWorkStatus'), literal('Published'), version.doc()))
        store.add(st(version, created, literal(date), version.doc()))
      }
      store.fetcher = {
        load: vi.fn(async (resource: { uri?: string }) => {
          if (resource.uri === denied.doc().uri) throw Object.assign(new Error('Forbidden'), { status: 403 })
        })
      }

      await expect(publishedQuestionnaireForTake(store, questionnaire)).resolves.toEqual(accessible)
    })

    it('lists a logged-in user’s latest published version as a direct Take entry', async () => {
      const store = graph() as any
      const questionnaire = sym('https://pod.example/questionnaires/owned/index.ttl#this')
      const oldVersion = sym('https://pod.example/questionnaires/owned/published/old/index.ttl#this')
      const latestVersion = sym('https://pod.example/questionnaires/owned/published/latest/index.ttl#this')
      const draft = sym('https://pod.example/questionnaires/draft/index.ttl#this')
      const status = sym('https://schema.org/creativeWorkStatus')
      const quiz = sym('https://schema.org/Quiz')
      const created = sym('http://purl.org/dc/terms/created')

      store.add(st(questionnaire, sym('http://purl.org/dc/terms/hasVersion'), oldVersion, questionnaire.doc()))
      store.add(st(questionnaire, sym('http://purl.org/dc/terms/hasVersion'), latestVersion, questionnaire.doc()))
      store.add(st(questionnaire, rdf('type'), quiz, questionnaire.doc()))
      store.add(st(questionnaire, status, literal('Published'), questionnaire.doc()))
      for (const [version, date] of [[oldVersion, '2026-01-01T00:00:00.000Z'], [latestVersion, '2026-02-01T00:00:00.000Z']] as const) {
        store.add(st(version, rdf('type'), quiz, version.doc()))
        store.add(st(version, status, literal('Published'), version.doc()))
        store.add(st(version, created, literal(date), version.doc()))
      }
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

      const documents = new Map<string, Promise<void>>()
      const indexed = await ownPublishedQuestionnaires(store, [questionnaire, latestVersion], undefined, documents)
      expect(indexed.map(entry => entry.subject.uri)).toEqual([latestVersion.uri])
      const entries = await ownPublishedQuestionnaires(store, [questionnaire, draft, latestVersion], undefined, documents)

      expect(entries.map(entry => entry.subject.uri)).toEqual([latestVersion.uri])
      expect(store.fetcher.load.mock.calls.map(([document]: [typeof questionnaire]) => document.uri).sort())
        .toEqual([questionnaire, draft, oldVersion, latestVersion].map(document => document.doc().uri).sort())
      await expect(publishedQuestionnaireForTake(store, entries[0].subject)).resolves.toEqual(latestVersion)
    })

    it('loads registered documents before deciding which published versions to list', async () => {
      const store = graph() as any
      const questionnaire = sym('https://pod.example/quiz/index.ttl#this')
      const version = sym('https://pod.example/quiz/published/v1/index.ttl#this')
      store.fetcher = {
        load: vi.fn(async (resource: { uri?: string }) => {
          if (resource.uri === questionnaire.doc().uri) {
            store.add(st(questionnaire, sym('http://purl.org/dc/terms/hasVersion'), version, questionnaire.doc()))
          }
          if (resource.uri === version.doc().uri) {
            store.add(st(version, rdf('type'), sym('https://schema.org/Quiz'), version.doc()))
            store.add(st(version, sym('https://schema.org/creativeWorkStatus'), literal('Published'), version.doc()))
          }
        })
      }

      const entries = await ownPublishedQuestionnaires(store, [questionnaire])

      expect(entries.map(entry => entry.subject.uri)).toEqual([version.uri])
      expect(store.fetcher.load).toHaveBeenCalledWith(questionnaire.doc(), { force: true, clearPreviousData: true })
    })

    it('does not trust cached publication data after the registered document fails to load', async () => {
      const store = graph() as any
      const subject = sym('https://pod.example/quiz/index.ttl#this')
      const failure = new Error('Unavailable')
      store.add(st(subject, rdf('type'), sym('https://schema.org/Quiz'), subject.doc()))
      store.add(st(subject, sym('https://schema.org/creativeWorkStatus'), literal('Published'), subject.doc()))
      store.fetcher = { load: vi.fn().mockRejectedValue(failure) }
      const report = vi.fn()

      await expect(ownPublishedQuestionnaires(store, [subject], report)).resolves.toEqual([])
      expect(report).toHaveBeenCalledWith(subject, failure)
    })

    it('does not classify publication metadata from a different document as the quiz status', async () => {
      const store = graph() as any
      const subject = sym('https://pod.example/quiz/index.ttl#this')
      const other = sym('https://pod.example/other.ttl')
      store.add(st(subject, rdf('type'), sym('https://schema.org/Quiz'), subject.doc()))
      store.add(st(subject, sym('https://schema.org/creativeWorkStatus'), literal('Published'), other))
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

      await expect(ownPublishedQuestionnaires(store, [subject])).resolves.toEqual([])
    })

    it('keeps only the latest published version when versions are registered directly', async () => {
      const store = graph() as any
      const questionnaire = sym('https://pod.example/questionnaires/owned/index.ttl#this')
      const oldVersion = sym('https://pod.example/questionnaires/owned/published/old/index.ttl#this')
      const latestVersion = sym('https://pod.example/questionnaires/owned/published/latest/index.ttl#this')
      const status = sym('https://schema.org/creativeWorkStatus')
      const quiz = sym('https://schema.org/Quiz')
      const created = sym('http://purl.org/dc/terms/created')

      store.add(st(questionnaire, sym('http://purl.org/dc/terms/hasVersion'), oldVersion, questionnaire.doc()))
      store.add(st(questionnaire, sym('http://purl.org/dc/terms/hasVersion'), latestVersion, questionnaire.doc()))
      for (const [version, date] of [[oldVersion, '2026-01-01T00:00:00.000Z'], [latestVersion, '2026-02-01T00:00:00.000Z']] as const) {
        store.add(st(version, rdf('type'), quiz, version.doc()))
        store.add(st(version, status, literal('Published'), version.doc()))
        store.add(st(version, created, literal(date), version.doc()))
      }
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

      const entries = await ownPublishedQuestionnaires(store, [oldVersion, latestVersion])

      expect(entries.map(entry => entry.subject.uri)).toEqual([latestVersion.uri])
    })

    it('checks a known parent for newer versions even when only an older version is registered', async () => {
      const store = graph() as any
      const parent = sym('https://pod.example/quiz/index.ttl#this')
      const older = sym('https://pod.example/quiz/published/v1/index.ttl#this')
      const newer = sym('https://pod.example/quiz/published/v2/index.ttl#this')
      for (const [version, date] of [[older, '2026-01-01'], [newer, '2026-02-01']] as const) {
        store.add(st(parent, sym('http://purl.org/dc/terms/hasVersion'), version, parent.doc()))
        store.add(st(version, rdf('type'), sym('https://schema.org/Quiz'), version.doc()))
        store.add(st(version, sym('https://schema.org/creativeWorkStatus'), literal('Published'), version.doc()))
        store.add(st(version, sym('http://purl.org/dc/terms/created'), literal(date), version.doc()))
      }
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

      const entries = await ownPublishedQuestionnaires(store, [older])

      expect(entries.map(entry => entry.subject.uri)).toEqual([newer.uri])
      expect(store.fetcher.load).toHaveBeenCalledWith(parent.doc(), { force: true, clearPreviousData: true })
    })

    it('loads the parent of a directly registered snapshot before selecting its latest version', async () => {
      const store = graph() as any
      const parent = sym('https://pod.example/quiz/index.ttl#this')
      const older = sym('https://pod.example/quiz/published/v1/index.ttl#this')
      const newer = sym('https://pod.example/quiz/published/v2/index.ttl#this')
      store.fetcher = {
        load: vi.fn(async (resource: { uri?: string }) => {
          if (resource.uri === parent.doc().uri) {
            for (const version of [older, newer]) {
              store.add(st(parent, sym('http://purl.org/dc/terms/hasVersion'), version, parent.doc()))
            }
          }
          for (const [version, date] of [[older, '2026-01-01'], [newer, '2026-02-01']] as const) {
            if (resource.uri === version.doc().uri) {
              store.add(st(version, rdf('type'), sym('https://schema.org/Quiz'), version.doc()))
              store.add(st(version, sym('https://schema.org/creativeWorkStatus'), literal('Published'), version.doc()))
              store.add(st(version, sym('http://purl.org/dc/terms/created'), literal(date), version.doc()))
            }
          }
        })
      }

      const entries = await ownPublishedQuestionnaires(store, [older])

      expect(entries.map(entry => entry.subject.uri)).toEqual([newer.uri])
      expect(store.fetcher.load).toHaveBeenCalledWith(parent.doc(), { force: true, clearPreviousData: true })
    })

    it('does not offer an unlinked snapshot as the latest published version', async () => {
      const store = graph() as any
      const snapshot = sym('https://pod.example/quiz/published/v1/index.ttl#this')
      store.add(st(snapshot, rdf('type'), sym('https://schema.org/Quiz'), snapshot.doc()))
      store.add(st(snapshot, sym('https://schema.org/creativeWorkStatus'), literal('Published'), snapshot.doc()))
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }
      const report = vi.fn()

      await expect(ownPublishedQuestionnaires(store, [snapshot], report)).resolves.toEqual([])
      expect(report).toHaveBeenCalledWith(snapshot, expect.objectContaining({
        message: 'The published version is not linked from its questionnaire.'
      }))
    })

    it('reports versions that cannot be ordered instead of choosing one arbitrarily', async () => {
      const store = graph() as any
      const parent = sym('https://pod.example/quiz/index.ttl#this')
      const older = sym('https://pod.example/quiz/published/v1/index.ttl#this')
      const newer = sym('https://pod.example/quiz/published/v2/index.ttl#this')
      for (const version of [older, newer]) {
        store.add(st(parent, sym('http://purl.org/dc/terms/hasVersion'), version, parent.doc()))
        store.add(st(version, rdf('type'), sym('https://schema.org/Quiz'), version.doc()))
        store.add(st(version, sym('https://schema.org/creativeWorkStatus'), literal('Published'), version.doc()))
      }
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }
      const report = vi.fn()

      await expect(ownPublishedQuestionnaires(store, [parent], report)).resolves.toEqual([])
      expect(report).toHaveBeenCalledWith(parent, expect.objectContaining({
        message: 'Published versions do not have distinct, valid creation dates.'
      }))
    })

    it('does not present an older version as the latest when a linked version cannot be loaded', async () => {
      const store = graph() as any
      const questionnaire = sym('https://pod.example/questionnaires/owned/index.ttl#this')
      const older = sym('https://pod.example/questionnaires/owned/published/v1/index.ttl#this')
      const newer = sym('https://pod.example/questionnaires/owned/published/v2/index.ttl#this')
      const hasVersion = sym('http://purl.org/dc/terms/hasVersion')
      store.add(st(questionnaire, hasVersion, older, questionnaire.doc()))
      store.add(st(questionnaire, hasVersion, newer, questionnaire.doc()))
      store.add(st(older, rdf('type'), sym('https://schema.org/Quiz'), older.doc()))
      store.add(st(older, sym('https://schema.org/creativeWorkStatus'), literal('Published'), older.doc()))
      const failure = Object.assign(new Error('Forbidden'), { status: 403 })
      store.fetcher = {
        load: vi.fn(async (resource: { uri?: string }) => {
          if (resource.uri === newer.doc().uri) throw failure
        })
      }
      const onVersionLoadFailure = vi.fn()

      const entries = await ownPublishedQuestionnaires(store, [older, questionnaire], onVersionLoadFailure)

      expect(entries).toEqual([])
      expect(onVersionLoadFailure).toHaveBeenCalledWith(questionnaire, failure)
    })

    it('keeps distinct published questionnaires in the Take library', async () => {
      const store = graph() as any
      const first = sym('https://pod.example/questionnaires/first/index.ttl#this')
      const second = sym('https://pod.example/questionnaires/second/index.ttl#this')
      const quiz = sym('https://schema.org/Quiz')
      const status = sym('https://schema.org/creativeWorkStatus')

      for (const subject of [first, second]) {
        store.add(st(subject, rdf('type'), quiz, subject.doc()))
        store.add(st(subject, status, literal('Published'), subject.doc()))
      }
      store.fetcher = { load: vi.fn().mockResolvedValue(undefined) }

      const entries = await ownPublishedQuestionnaires(store, [first, second])

      expect(entries.map(entry => entry.subject.uri)).toEqual([first.uri, second.uri])
    })
  })
})
