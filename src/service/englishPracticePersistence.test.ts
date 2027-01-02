import { graph, parse, sym, type Fetcher, type LiveStore } from 'rdflib'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createWritingPracticeResource,
  loadEnglishPracticeAttempts,
  loadEnglishPracticeDraft,
  loadEnglishPracticeDrafts,
  deleteEnglishPracticeDraft,
  saveEnglishPracticeAttempt,
  loadSentenceWorkshopAttempts,
  saveSentenceWorkshopAttempt,
  saveEnglishPracticeDraft,
  type EnglishPracticeAttempt,
  type SentenceWorkshopAttempt
} from './englishPracticePersistence'

vi.mock('./types', () => ({
  createContainerIfMissing: vi.fn().mockResolvedValue(false),
  ensureTrailingSlash: (uri: string) => uri.endsWith('/') ? uri : `${uri}/`
}))

const user = sym('https://learner.example/profile/card#me')
const workspace = 'https://learner.example/storage/Questionnaires/'
const feedback = {
  overallFeedback: 'Good use of evidence.',
  strengths: ['Clear point'],
  areasToImprove: ['Explain the example'],
  paragraphFeedback: [{ paragraph: 1, feedback: 'Clear support.', suggestion: 'Add a link.' }],
  needsReview: false
}

function fixture () {
  const store = graph() as LiveStore
  const documents = new Map<string, { data: string, etag: string }>()
  const load = vi.fn(async (document: { uri: string }) => {
    const saved = documents.get(document.uri)
    if (!saved) throw Object.assign(new Error('Not found'), { status: 404 })
    store.removeDocument(sym(document.uri))
    parse(saved.data, store, document.uri, 'text/turtle')
    return new Response(saved.data, { headers: { etag: saved.etag } })
  })
  const webOperation = vi.fn(async (_method: string, uri: string, options: {
    data: string
    headers: Record<string, string>
  }) => {
    const saved = documents.get(uri)
    const conditionMatches = saved
      ? options.headers['If-Match'] === saved.etag
      : options.headers['If-None-Match'] === '*'
    if (!conditionMatches) return new Response('', { status: 412 })
    if (_method === 'DELETE') {
      documents.delete(uri)
      return new Response('', { status: 200 })
    }
    const etag = `"${Number(saved?.etag.replace(/"/g, '') ?? 0) + 1}"`
    documents.set(uri, { data: options.data, etag })
    if (uri.includes('/english-practice/attempts/') || uri.includes('/english-practice/workshops/')) {
      if (!uri.endsWith('.ttl')) return new Response('', { status: 201, headers: { etag } })
      const container = uri.slice(0, uri.lastIndexOf('/') + 1)
      const members = [...documents.keys()]
        .filter(member => member.startsWith(container) && member.endsWith('.ttl'))
        .map(member => `<${member}>`)
        .join(', ')
      documents.set(container, {
        data: `@prefix ldp: <http://www.w3.org/ns/ldp#>. <> ldp:contains ${members}.`,
        etag: '"1"'
      })
    }
    return new Response('', { status: 201, headers: { etag } })
  })
  store.fetcher = { load, webOperation } as unknown as Fetcher
  return { store, load, webOperation, documents }
}

function attempt (id: string, createdAt: string): EnglishPracticeAttempt {
  return {
    id,
    practiceType: 'paragraph',
    promptId: 'persuasive-1',
    prompt: 'Explain why students should or should not use phones during school breaks.',
    response: `Attempt ${id}`,
    feedback,
    createdAt
  }
}

describe('English practice Pod persistence', () => {
  beforeEach(() => vi.clearAllMocks())

  it('saves and restores private drafts per practice type and prompt', async () => {
    const { store, webOperation } = fixture()
    const draft = {
      practiceType: 'paragraph' as const,
      promptId: 'persuasive-1',
      response: 'My saved paragraph.',
      updatedAt: '2026-11-18T10:00:00.000Z'
    }

    await expect(loadEnglishPracticeDraft(store, user, workspace, draft.practiceType, draft.promptId))
      .resolves.toBeUndefined()
    await saveEnglishPracticeDraft(store, user, workspace, draft)

    await expect(loadEnglishPracticeDraft(store, user, workspace, draft.practiceType, draft.promptId))
      .resolves.toEqual(draft)
    expect(webOperation.mock.calls[0]?.[2].headers).toEqual({ 'If-None-Match': '*' })

    await saveEnglishPracticeDraft(store, user, workspace, { ...draft, response: 'Updated paragraph.' })
    expect(webOperation.mock.calls[1]?.[2].headers).toEqual({ 'If-Match': '"1"' })
    await expect(loadEnglishPracticeDraft(store, user, workspace, 'essay', 'persuasive-argumentative-1'))
      .resolves.toBeUndefined()
  })

  it('creates a Writing Practice resource in the selected folder', async () => {
    const { store, documents } = fixture()
    const folder = `${workspace}Writing/Animal-Farm/`

    await expect(createWritingPracticeResource(store, user, folder, 'Animal Farm', 'essay')).resolves.toEqual({
      resource: sym(`${folder}animal-farm.ttl`),
      folderUrl: folder,
      title: 'Animal Farm',
      practiceType: 'essay'
    })

    expect(documents.get(`${folder}animal-farm.ttl`)?.data).toContain('WritingPractice')
    expect(documents.get(`${folder}animal-farm.ttl`)?.data).toContain('Animal Farm')
  })

  it('round-trips an optional custom question alongside the essay draft', async () => {
    const { store } = fixture()
    const draft = {
      practiceType: 'essay' as const,
      promptId: 'custom',
      prompt: 'How does the setting shape the story?',
      response: 'The setting changes the mood.',
      updatedAt: '2026-11-18T10:00:00.000Z'
    }

    await saveEnglishPracticeDraft(store, user, workspace, draft)
    await expect(loadEnglishPracticeDraft(store, user, workspace, 'essay', 'custom')).resolves.toEqual(draft)
    expect(store.fetcher?.webOperation).toHaveBeenCalledWith(
      'PUT',
      `${workspace}essay-custom.ttl`,
      expect.anything()
    )
    await saveEnglishPracticeDraft(store, user, workspace, { ...draft, prompt: '' })
    await expect(loadEnglishPracticeDraft(store, user, workspace, 'essay', 'custom'))
      .resolves.toEqual({ ...draft, prompt: '' })
  })

  it('migrates a legacy custom draft into the direct writing resource', async () => {
    const { store, documents } = fixture()
    const resource = sym(`${workspace}dangersoflackofcriticalthinking.ttl`)
    const legacy = `${workspace}english-practice/drafts/paragraph-custom-paragraph.ttl`
    documents.set(resource.uri, {
      etag: '"1"',
      data: `@prefix quiz: <https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#>.
        @prefix dct: <http://purl.org/dc/terms/>.
        <${resource.uri}#this> quiz:practiceType "paragraph"; quiz:promptId "custom-paragraph";
          quiz:response ""; quiz:updatedAt "2026-11-18T10:00:00.000Z";
          dct:creator <${user.uri}>.`
    })
    documents.set(legacy, {
      etag: '"1"',
      data: `@prefix quiz: <https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#>.
        @prefix dct: <http://purl.org/dc/terms/>.
        <${legacy}#this> quiz:practiceType "paragraph"; quiz:promptId "custom-paragraph";
          quiz:prompt "How does the setting shape the story?";
          quiz:response "The setting changes the mood.";
          quiz:updatedAt "2026-11-18T10:00:00.000Z";
          dct:creator <${user.uri}>.`
    })

    await expect(loadEnglishPracticeDraft(
      store, user, workspace, 'paragraph', 'custom-paragraph', resource
    )).resolves.toMatchObject({
      prompt: 'How does the setting shape the story?',
      response: 'The setting changes the mood.'
    })
    expect(documents.has(legacy)).toBe(false)
    expect(documents.get(resource.uri)?.data).toContain('How does the setting shape the story?')
  })

  it('lists saved paragraph and essay drafts for later retrieval', async () => {
    const { store, documents } = fixture()
    const paragraph = {
      practiceType: 'paragraph' as const,
      promptId: 'persuasive-1',
      response: 'A saved paragraph.',
      updatedAt: '2026-11-18T10:00:00.000Z'
    }
    const essay = {
      practiceType: 'essay' as const,
      promptId: 'persuasive-argumentative-1',
      response: 'A saved essay.',
      updatedAt: '2026-11-19T10:00:00.000Z'
    }
    await saveEnglishPracticeDraft(store, user, workspace, paragraph)
    await saveEnglishPracticeDraft(store, user, workspace, essay)
    await saveEnglishPracticeDraft(store, user, workspace, {
      practiceType: 'paragraph',
      promptId: 'descriptive-1',
      response: '',
      updatedAt: '2026-11-20T10:00:00.000Z'
    })
    documents.set(`${workspace}english-practice/drafts/`, {
      data: `
        @prefix ldp: <http://www.w3.org/ns/ldp#> .
        <> ldp:contains <${workspace}english-practice/drafts/paragraph-persuasive-1.ttl> ;
          ldp:contains <${workspace}english-practice/drafts/essay-persuasive-argumentative-1.ttl> ;
          ldp:contains <${workspace}english-practice/drafts/paragraph-descriptive-1.ttl> .
      `,
      etag: '"1"'
    })

    await expect(loadEnglishPracticeDrafts(store, user, workspace)).resolves.toEqual([essay, paragraph])
  })

  it('deletes a submitted draft without affecting attempt history', async () => {
    const { store, documents, webOperation } = fixture()
    await saveEnglishPracticeDraft(store, user, workspace, {
      practiceType: 'paragraph',
      promptId: 'persuasive-1',
      response: 'Submitted paragraph.',
      updatedAt: '2026-11-18T10:00:00.000Z'
    })

    await deleteEnglishPracticeDraft(store, user, workspace, 'paragraph', 'persuasive-1')

    expect(documents.has(`${workspace}english-practice/drafts/paragraph-persuasive-1.ttl`)).toBe(false)
    expect(webOperation).toHaveBeenLastCalledWith(
      'DELETE',
      `${workspace}english-practice/drafts/paragraph-persuasive-1.ttl`,
      { headers: { 'If-Match': '"1"' } }
    )
  })

  it('keeps every submitted response and feedback in an ordered history', async () => {
    const { store, documents } = fixture()
    const older = attempt('older', '2026-11-17T10:00:00.000Z')
    const newer = {
      ...attempt('newer', '2026-11-18T10:00:00.000Z'),
      activity: sym(`${workspace}paragraph-assignment.ttl`)
    }

    await saveEnglishPracticeAttempt(store, user, workspace, older)
    await saveEnglishPracticeAttempt(store, user, workspace, newer)
    await saveEnglishPracticeAttempt(store, user, workspace, newer)

    await expect(loadEnglishPracticeAttempts(store, user, workspace)).resolves.toEqual([newer, older])
    expect(documents.get(`${workspace}english-practice/attempts/paragraph-older.ttl`)?.
      data).toContain('Attempt older')
    expect(documents.get(`${workspace}english-practice/attempts/paragraph-newer.ttl`)?.
      data).toContain('Attempt newer')
    expect(documents.get(`${workspace}english-practice/attempts/paragraph-newer.ttl`)?.
      data).toContain('Good use of evidence.')
  })

  it('rejects history that belongs to another Pod user', async () => {
    const { store } = fixture()
    await saveEnglishPracticeDraft(store, user, workspace, {
      practiceType: 'paragraph',
      promptId: 'persuasive-1',
      response: 'Private response',
      updatedAt: '2026-11-18T10:00:00.000Z'
    })

    await expect(loadEnglishPracticeDraft(
      store, sym('https://another.example/profile/card#me'), workspace, 'paragraph', 'persuasive-1'
    )).rejects.toThrow(/different user/)
  })

  it('stores a Sentence Workshop attempt linked to the source paragraph attempt', async () => {
    const { store, documents } = fixture()
    const source = attempt('source', '2026-11-18T10:00:00.000Z')
    const workshop: SentenceWorkshopAttempt = {
      id: 'workshop',
      sourceAttemptId: source.id,
      originalParagraph: source.response,
      revisedParagraph: 'A revised paragraph.',
      selectedIndex: 0,
      createdAt: '2026-11-18T10:05:00.000Z',
      sentences: [{
        position: 0,
        originalText: 'Attempt source.',
        revision: 'Attempt source was revised.',
        reviewed: true
      }],
      linkReview: {
        positions: [0],
        originalText: 'Attempt source was revised.',
        revision: 'As a result, the revised sentence follows naturally.',
        reviewed: true,
        assessment: {
          overallFeedback: 'The ideas connect clearly.',
          focus: 'Keep the cause-and-effect relationship explicit.',
          hint: 'Show why the second idea follows.',
          exampleRevision: 'Therefore, the revised sentence follows naturally.',
          revisionFeedback: 'The link is clear.',
          revisionReady: true
        }
      }
    }

    await saveSentenceWorkshopAttempt(store, user, workspace, source, workshop)

    const resource = documents.get(`${workspace}english-practice/workshops/source-workshop.ttl`)
    expect(resource?.data).toContain('SentenceWorkshopAttempt')
    expect(resource?.data).toContain('sourceParagraph')
    expect(resource?.data).toContain('Attempt source was revised.')
    expect(resource?.data).toContain('selectedIndex')
    expect(resource?.data).toContain('linkReview')
    expect(resource?.data).toContain('The ideas connect clearly.')
    const [restored] = await loadSentenceWorkshopAttempts(store, user, workspace, source)
    expect(restored).toMatchObject({ id: 'workshop', selectedIndex: 0 })
    const { linkReview, ...progress } = restored
    await saveSentenceWorkshopAttempt(store, user, workspace, source, {
      ...progress,
      sentences: [{ ...progress.sentences[0], revision: '', reviewed: false }]
    })
    const updated = await loadSentenceWorkshopAttempts(store, user, workspace, source)
    expect(updated).toHaveLength(1)
    expect(updated[0].sentences[0]).toMatchObject({ revision: '', reviewed: false })
    expect(updated[0].linkReview).toBeUndefined()
  })
})
