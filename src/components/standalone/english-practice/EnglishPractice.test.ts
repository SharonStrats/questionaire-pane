// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { sym, type LiveStore } from 'rdflib'
import type EnglishPractice from './EnglishPractice'
import type {
  EnglishPracticeAttempt, EnglishPracticeDraft,
  loadEnglishPracticeAttempts, loadEnglishPracticeDraft
} from '../../../service/englishPracticePersistence'
import './EnglishPractice'

const mocks = vi.hoisted(() => ({
  saveDraft: vi.fn(),
  deleteDraft: vi.fn(),
  saveAttempt: vi.fn(),
  assess: vi.fn(),
  loadDraft: vi.fn<typeof loadEnglishPracticeDraft>(async () => undefined),
  loadDrafts: vi.fn(async () => [] as EnglishPracticeDraft[]),
  loadAttempts: vi.fn<typeof loadEnglishPracticeAttempts>(async () => [])
}))

vi.mock('../../../service/englishPracticePersistence', () => ({
  loadEnglishPracticeDraft: mocks.loadDraft,
  loadEnglishPracticeDrafts: mocks.loadDrafts,
  loadEnglishPracticeAttempts: mocks.loadAttempts,
  saveEnglishPracticeDraft: mocks.saveDraft,
  deleteEnglishPracticeDraft: mocks.deleteDraft,
  saveEnglishPracticeAttempt: mocks.saveAttempt,
  englishPracticeDraftResource: vi.fn(() => sym('https://pod.example/workspace/english-practice/drafts/paragraph-persuasion-1.ttl'))
}))

vi.mock('../../../service/essayFeedbackClient', () => ({
  EssayFeedbackClient: class {
    assess = mocks.assess
  }
}))

afterEach(() => {
  document.body.replaceChildren()
  vi.resetAllMocks()
})

describe('English practice submission', () => {
  it('opens an assigned prompt and locks prompt selection', async () => {
    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.initialPromptId = 'assigned-prompt'
    element.initialPromptText = 'Use evidence to explain your position.'
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)

    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('h1')?.textContent)
      .toContain('Use evidence to explain your position.'))
    expect(element.shadowRoot?.querySelectorAll('.english-paragraph-prompt-button')).toHaveLength(0)
    expect(element.shadowRoot?.querySelector<HTMLSelectElement>('[aria-label="Grade"]')?.disabled).toBe(true)
    expect(element.shadowRoot?.querySelector<HTMLSelectElement>('[aria-label="Question source"]')?.disabled).toBe(true)
    expect(element.shadowRoot?.querySelector<HTMLTextAreaElement>('.english-paragraph-response-field textarea')?.disabled).toBe(false)
  })

  it('keeps a custom question read-only while taking it', async () => {
    mocks.loadDraft.mockResolvedValue({
      practiceType: 'paragraph',
      promptId: 'custom-paragraph',
      prompt: 'Explain how the setting shapes the story.',
      response: '',
      updatedAt: '2026-11-18T10:00:00.000Z'
    })
    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.initialPromptId = 'custom-paragraph'
    element.initialPromptText = 'Explain how the setting shapes the story.'
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)

    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('.english-paragraph-sidebar h1')?.textContent)
      .toContain('Explain how the setting shapes the story.'))
    expect(element.shadowRoot?.querySelector('.english-custom-prompt')).toBeNull()
    expect(element.shadowRoot?.querySelector('questionaire-pane-formatting-toolbar')).toBeNull()
    expect(element.shadowRoot?.querySelector<HTMLSelectElement>('[aria-label="Grade"]')?.disabled).toBe(true)
    expect(element.shadowRoot?.querySelector<HTMLSelectElement>('[aria-label="Question source"]')?.disabled).toBe(true)
    expect(element.shadowRoot?.querySelector<HTMLTextAreaElement>('.english-paragraph-response-field textarea')?.disabled).toBe(false)
  })

  it('saves a non-owner response as an attempt without writing the draft', async () => {
    mocks.assess.mockResolvedValue({
      overallFeedback: 'Well done.', strengths: [], areasToImprove: [], paragraphFeedback: [], needsReview: false
    })
    mocks.saveAttempt.mockImplementation(async (_store, _user, _workspace, attempt) => attempt)
    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.initialPromptId = 'custom-paragraph'
    element.initialPromptText = 'Explain how the setting shapes the story.'
    element.endpoint = 'https://services.example/feedback'
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)

    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('textarea')).not.toBeNull())
    const response = element.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea')!
    response.value = 'The setting creates tension.'
    response.dispatchEvent(new Event('input', { bubbles: true }))
    await new Promise(resolve => setTimeout(resolve, 750))

    expect(mocks.saveDraft).not.toHaveBeenCalled()
    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submit')!.click()
    await vi.waitFor(() => expect(mocks.saveAttempt).toHaveBeenCalledTimes(1))
    expect(mocks.deleteDraft).not.toHaveBeenCalled()
    expect(mocks.saveAttempt.mock.calls[0][3].response).toBe('The setting creates tension.')
  })

  it('lets the owner edit a custom paragraph resource', async () => {
    const user = sym('https://pod.example/profile#me')
    const resource = sym('https://pod.example/workspace/my-paragraph.ttl')
    const store = { any: vi.fn().mockReturnValue(user) } as unknown as LiveStore
    mocks.loadDraft.mockResolvedValue({
      practiceType: 'paragraph',
      promptId: 'custom-paragraph',
      prompt: 'Explain how the setting shapes the story.',
      response: '',
      updatedAt: '2026-11-18T10:00:00.000Z'
    })
    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.initialPromptId = 'custom-paragraph'
    element.practiceResource = resource
    element.store = store
    element.user = user
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)

    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('.english-custom-prompt')).not.toBeNull())
    expect(element.shadowRoot?.querySelector<HTMLElement & { disabled: boolean }>('.english-custom-prompt questionaire-pane-formatted-text-editor')?.disabled).toBe(false)
    expect(element.shadowRoot?.querySelector<HTMLSelectElement>('[aria-label="Grade"]')?.disabled).toBe(false)
  })

  it('supports a custom paragraph question and persists its draft', async () => {
    let savedDraft: EnglishPracticeDraft | undefined
    mocks.saveDraft.mockImplementation(async (_store, _user, _workspace, draft) => { savedDraft = draft })

    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)

    await vi.waitFor(() => expect(Array.from(element.shadowRoot!.querySelectorAll<HTMLButtonElement>('.english-paragraph-prompt-button'))
      .find(button => button.textContent?.includes('Use your own question'))).not.toBeUndefined())
    expect(Array.from(element.shadowRoot!.querySelectorAll('button'))
      .find(button => button.textContent?.includes('Assign to study tracker'))).not.toBeUndefined()
    const ownQuestionButton = Array.from(element.shadowRoot!.querySelectorAll<HTMLButtonElement>('.english-paragraph-prompt-button'))
      .find(button => button.textContent?.includes('Use your own question'))!
    ownQuestionButton.click()
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('.english-custom-prompt')).not.toBeNull())

    const question = element.shadowRoot!.querySelector<HTMLElement & { value: string }>('.english-custom-prompt questionaire-pane-formatted-text-editor')!
    question.value = 'How does the setting affect the character?'
    question.dispatchEvent(new CustomEvent('questionaire-formatted-text-input', { bubbles: true, detail: { value: question.value } }))
    const response = element.shadowRoot!.querySelector<HTMLTextAreaElement>('.english-paragraph-response-field textarea')!
    response.value = 'The setting changes the character by creating pressure.'
    response.dispatchEvent(new Event('input'))
    await element.updateComplete
    await vi.waitFor(() => expect(savedDraft).toMatchObject({
      practiceType: 'paragraph',
      promptId: 'custom-paragraph',
      prompt: question.value,
      response: response.value
    }))
  })

  it('renders essay practice with essay guidance, a larger editor and prompt generation', async () => {
    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.initialPracticeType = 'essay'
    element.endpoint = 'https://service.example'
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)

    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('#english-essay-response-heading')).not.toBeNull())
    const root = element.shadowRoot!
    expect(root.textContent).toContain('Essay practice')
    expect(root.textContent).toContain('Your essay should include')
    expect(root.textContent).not.toContain('Generate 10 essay prompts')
    expect(root.querySelector<HTMLTextAreaElement>('textarea')?.getAttribute('rows')).toBe('22')
    expect(Array.from(root.querySelectorAll('button'))
      .find(button => button.textContent?.includes('Assign to study tracker'))).not.toBeUndefined()
  })

  it('saves and restores a custom essay question, submits it, and reviews it from history', async () => {
    let savedDraft: EnglishPracticeDraft | undefined
    let savedAttempt: EnglishPracticeAttempt | undefined
    mocks.saveDraft.mockImplementation(async (_store, _user, _workspace, draft) => { savedDraft = draft })
    mocks.loadDraft.mockImplementation(async (_store, _user, _workspace, type, id) =>
      type === 'essay' && id === 'custom' ? savedDraft : undefined)
    mocks.saveAttempt.mockImplementation(async (_store, _user, _workspace, attempt) => {
      savedAttempt = attempt
      return attempt
    })
    mocks.loadAttempts.mockImplementation(async () => savedAttempt ? [savedAttempt] : [])
    mocks.assess.mockResolvedValue({
      overallFeedback: 'Well done.', strengths: [], areasToImprove: [], paragraphFeedback: [], needsReview: false
    })

    const createPractice = async () => {
      const element = document.createElement('questionaire-english-practice') as EnglishPractice
      element.initialPracticeType = 'essay'
      element.endpoint = 'https://service.example'
      element.store = {} as LiveStore
      element.user = sym('https://pod.example/profile#me')
      element.workspaceUrl = 'https://pod.example/workspace/'
      document.body.append(element)
      await vi.waitFor(() => expect(element.shadowRoot?.querySelector<HTMLTextAreaElement>('.english-paragraph-response-field textarea')?.disabled).toBe(false))
      return element
    }
    const chooseOwnQuestion = async (element: EnglishPractice) => {
      const button = Array.from(element.shadowRoot!.querySelectorAll<HTMLButtonElement>('.english-paragraph-prompt-button'))
        .find(item => item.textContent?.includes('Use your own question'))!
      button.click()
      await vi.waitFor(() => expect(element.shadowRoot?.querySelector<HTMLElement & { disabled: boolean }>('.english-custom-prompt questionaire-pane-formatted-text-editor')?.disabled).toBe(false))
    }

    let element = await createPractice()
    const defaultQuestion = element.shadowRoot!.querySelector('.english-paragraph-sidebar h1')!.textContent
    await chooseOwnQuestion(element)
    const question = element.shadowRoot!.querySelector<HTMLElement & { value: string }>('.english-custom-prompt questionaire-pane-formatted-text-editor')!
    const response = element.shadowRoot!.querySelector<HTMLTextAreaElement>('.english-paragraph-response-field textarea')!
    response.value = 'My response.'
    response.dispatchEvent(new Event('input'))
    await element.updateComplete
    expect(element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submit')!.disabled).toBe(true)
    question.value = 'How does the setting shape the story?'
    question.dispatchEvent(new CustomEvent('questionaire-formatted-text-input', { bubbles: true, detail: { value: question.value } }))
    question.dispatchEvent(new Event('input'))
    await element.updateComplete
    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-prompt-button')!.click()
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('.english-custom-prompt')).toBeNull())
    expect(element.shadowRoot!.querySelector('.english-paragraph-sidebar h1')!.textContent).toBe(defaultQuestion)
    expect(savedDraft).toMatchObject({ promptId: 'custom', prompt: question.value, response: 'My response.' })

    element.remove()
    element = await createPractice()
    await chooseOwnQuestion(element)
    expect(element.shadowRoot!.querySelector<HTMLElement & { value: string }>('.english-custom-prompt questionaire-pane-formatted-text-editor')!.value).toBe(question.value)
    expect(element.shadowRoot!.querySelector<HTMLTextAreaElement>('.english-paragraph-response-field textarea')!.value).toBe('My response.')
    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submit')!.click()
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('.english-paragraph-submission')?.textContent).toContain(question.value))
    expect(mocks.assess.mock.calls[0][0].assignment).toContain(`Task: ${question.value}`)
    await vi.waitFor(() => expect(savedAttempt?.prompt).toBe(question.value))
    expect(element.shadowRoot!.querySelector('.english-practice-header .english-practice-history-button')).toBeNull()
  })

  it('prevents overwriting a custom draft when loading fails and allows retry', async () => {
    mocks.loadDraft.mockImplementation(async (_store, _user, _workspace, _type, id) => {
      if (id === 'custom') throw new Error('Pod unavailable')
      return undefined
    })

    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.initialPracticeType = 'essay'
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector<HTMLButtonElement>('.english-paragraph-prompt-button')?.disabled).toBe(false))
    Array.from(element.shadowRoot!.querySelectorAll<HTMLButtonElement>('.english-paragraph-prompt-button'))
      .find(button => button.textContent?.includes('Use your own question'))!.click()
    await vi.waitFor(() => expect(element.shadowRoot?.textContent).toContain('Pod unavailable'))
    expect(element.shadowRoot!.querySelector<HTMLElement & { disabled: boolean }>('.english-custom-prompt questionaire-pane-formatted-text-editor')!.disabled).toBe(true)
    expect(element.shadowRoot!.querySelector<HTMLTextAreaElement>('.english-paragraph-response-field textarea')!.disabled).toBe(true)
    expect(mocks.saveDraft).not.toHaveBeenCalled()
    mocks.loadDraft.mockResolvedValue({
      practiceType: 'essay', promptId: 'custom', prompt: 'A saved question?', response: 'A saved answer.',
      updatedAt: '2026-11-18T10:00:00.000Z'
    })
    Array.from(element.shadowRoot!.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent?.includes('Retry loading your custom draft'))!.click()
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector<HTMLElement & { value: string }>('.english-custom-prompt questionaire-pane-formatted-text-editor')?.value).toBe('A saved question?'))
    expect(element.shadowRoot!.querySelector<HTMLTextAreaElement>('.english-paragraph-response-field textarea')!.value).toBe('A saved answer.')
  })

  it.each(['paragraph', 'essay'] as const)('saves and restores a %s draft on demand', async practiceType => {
    const draft: EnglishPracticeDraft = {
      practiceType,
      promptId: practiceType === 'paragraph' ? 'persuasive-1' : 'persuasive-argumentative-1',
      response: 'A response to continue later.',
      updatedAt: '2026-11-28T10:00:00.000Z'
    }
    mocks.saveDraft.mockResolvedValue(undefined)
    mocks.loadDrafts.mockResolvedValue([draft])
    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.initialPracticeType = practiceType
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('textarea')?.disabled).toBe(false))
    const response = element.shadowRoot!.querySelector<HTMLTextAreaElement>('.english-paragraph-response-field textarea')!
    response.value = draft.response
    response.dispatchEvent(new Event('input'))
    await element.updateComplete
    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-save')!.click()
    await vi.waitFor(() => expect(mocks.saveDraft).toHaveBeenCalled())
    expect(element.shadowRoot!.querySelector('.english-practice-save-status')?.textContent).toContain('Draft saved')

    Array.from(element.shadowRoot!.querySelectorAll<HTMLButtonElement>('.english-paragraph-history-button'))
      .find(button => button.textContent?.includes('Saved drafts'))!.click()
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('.english-practice-draft')).not.toBeNull())
    expect(element.shadowRoot!.textContent).toContain(practiceType === 'paragraph'
      ? 'Explain why students should or should not be allowed to use phones during school breaks.'
      : 'Should mobile phones be banned in all Australian schools?')
    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-practice-review-button')!.click()
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector<HTMLTextAreaElement>('.english-paragraph-response-field textarea')?.value).toBe(draft.response))
    element.remove()
  })

  it('uses the paragraph feedback layout with an essay-specific rubric', async () => {
    mocks.saveDraft.mockResolvedValue(undefined)
    mocks.saveAttempt.mockImplementation(async (_store, _user, _workspace, attempt) => attempt)
    mocks.assess.mockResolvedValue({
      overallFeedback: 'Your argument is clear.',
      strengths: ['Clear contention'],
      areasToImprove: ['Explain evidence'],
      criterionFeedback: [{
        criterion: 'Ideas and content: a clear argument',
        score: 4,
        maxScore: 5,
        assessment: 'The contention is clear.',
        evidence: 'Your introduction states a position.',
        nextStep: 'Develop the counterargument.'
      }],
      paragraphFeedback: [],
      needsReview: false
    })

    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.initialPracticeType = 'essay'
    element.endpoint = 'https://service.example'
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('textarea')?.disabled).toBe(false))
    const textarea = element.shadowRoot!.querySelector('textarea')!
    textarea.value = 'My essay argument.'
    textarea.dispatchEvent(new Event('input'))
    await element.updateComplete
    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submit')!.click()

    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('.paragraph-feedback-rubric')).not.toBeNull())
    expect(element.shadowRoot!.querySelector('#paragraph-feedback-heading')?.textContent).toBe('Your essay feedback')
    expect(element.shadowRoot!.textContent).toContain('Ideas and content')
  })

  it('offers curated Animal Farm paragraph questions and evaluates them with the strong-paragraph structure', async () => {
    mocks.saveDraft.mockResolvedValue(undefined)
    mocks.saveAttempt.mockImplementation(async (_store, _user, _workspace, attempt) => attempt)
    mocks.assess.mockResolvedValue({
      overallFeedback: 'Clear point.', strengths: [], areasToImprove: [], paragraphFeedback: [], needsReview: false
    })

    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.endpoint = 'https://service.example'
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('textarea')?.disabled).toBe(false))

    const root = element.shadowRoot!
    const grade = root.querySelector<HTMLSelectElement>('select[aria-label="Grade"]')!
    grade.value = '10'
    grade.dispatchEvent(new Event('change'))
    await element.updateComplete
    const source = root.querySelector<HTMLSelectElement>('select[aria-label="Question source"]')!
    source.value = 'animal-farm'
    source.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(root.querySelector('h1')?.textContent)
      .toBe('How does Orwell show that a lack of education makes the animals vulnerable to manipulation?'))

    const textarea = root.querySelector<HTMLTextAreaElement>('.english-paragraph-response-field textarea')!
    textarea.value = 'Orwell shows the animals cannot read the commandments.'
    textarea.dispatchEvent(new Event('input'))
    await element.updateComplete
    root.querySelector<HTMLButtonElement>('.english-paragraph-submit')!.click()

    await vi.waitFor(() => expect(mocks.assess).toHaveBeenCalled())
    const request = mocks.assess.mock.calls[0][0]
    expect(request.assignment).toContain('Theme: Failure of intellect')
    expect(request.rubric.map((item: { criterion: string }) => item.criterion))
      .toContainEqual(expect.stringMatching(/^Paragraph structure \(Point, Evidence, Explanation, Analysis, Link\):/))
  })

  it.each(['paragraph', 'essay'] as const)('shows the submitted %s in feedback and saved history', async practiceType => {
    let savedAttempt: EnglishPracticeAttempt | undefined
    mocks.saveDraft.mockResolvedValue(undefined)
    mocks.saveAttempt.mockImplementation(async (_store, _user, _workspace, attempt) => {
      savedAttempt = attempt
      return attempt
    })
    mocks.loadAttempts.mockImplementation(async () => savedAttempt ? [savedAttempt] : [])
    mocks.assess.mockResolvedValue({
      overallFeedback: 'Well done.', strengths: [], areasToImprove: [], paragraphFeedback: [], needsReview: false
    })

    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.initialPracticeType = practiceType
    element.endpoint = 'https://service.example'
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('textarea')?.disabled).toBe(false))
    const answer = 'First line.\n\nSecond line with <strong>text</strong>.'
    const textarea = element.shadowRoot!.querySelector('textarea')!
    textarea.value = answer
    textarea.dispatchEvent(new Event('input'))
    await element.updateComplete
    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submit')!.click()
    await vi.waitFor(() => expect(savedAttempt).toBeDefined())
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('.english-practice-submitted-writing')).not.toBeNull())

    const checkWriting = () => {
      const details = element.shadowRoot!.querySelector<HTMLDetailsElement>('.english-practice-submitted-writing')!
      expect(details.open).toBe(false)
      expect(details.querySelector('summary')?.textContent).toBe(`View your ${practiceType}`)
      expect(details.querySelector('p')?.textContent).toBe(answer)
      expect(details.querySelector('strong')).toBeNull()
      details.open = true
      expect(details.open).toBe(true)
    }
    checkWriting()
    expect(element.shadowRoot!.querySelector('.english-paragraph-submission h2')?.textContent).toBe(savedAttempt!.prompt)

    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submission button')!.click()
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('textarea')?.value).toBe(''))
    expect(Array.from(element.shadowRoot!.querySelectorAll<HTMLButtonElement>('.english-practice-history-button'))
      .some(button => button.textContent?.includes('My English attempts'))).toBe(false)
  })

  it('starts a fresh answer to the same question after feedback and saves both attempts', async () => {
    mocks.saveDraft.mockResolvedValue(undefined)
    mocks.saveAttempt.mockImplementation(async (_store, _user, _workspace, attempt) => attempt)
    mocks.assess.mockResolvedValue({
      overallFeedback: 'Well done.',
      strengths: [],
      areasToImprove: [],
      paragraphFeedback: [],
      needsReview: false
    })

    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.endpoint = 'https://service.example'
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('textarea')?.disabled).toBe(false))
    const question = element.shadowRoot!.querySelector('h1')!.textContent
    const writeAndSubmit = async (answer: string) => {
      const textarea = element.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea')!
      textarea.value = answer
      textarea.dispatchEvent(new Event('input'))
      await element.updateComplete
      element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submit')!.click()
      await vi.waitFor(() => expect(element.shadowRoot?.querySelector('.english-paragraph-feedback-view')).not.toBeNull())
      await vi.waitFor(() => expect(mocks.saveAttempt).toHaveBeenCalled())
    }

    await writeAndSubmit('First answer.')
    expect(element.shadowRoot!.querySelector('.english-paragraph-submission')!.textContent).not.toContain('First answer.')
    expect(element.shadowRoot!.textContent).toContain('Well done.')
    expect(element.shadowRoot!.querySelector('.paragraph-feedback-score')).toBeNull()
    expect(element.shadowRoot!.querySelector('progress')).toBeNull()
    await vi.waitFor(() => expect(mocks.deleteDraft).toHaveBeenCalledWith(
      element.store, element.user, element.workspaceUrl, 'paragraph', expect.any(String)
    ))
    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submission button')!.click()
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('textarea')).not.toBeNull())
    expect(element.shadowRoot!.querySelector('h1')!.textContent).toBe(question)
    expect(element.shadowRoot!.querySelector('textarea')!.value).toBe('')

    await writeAndSubmit('A different answer.')
    await vi.waitFor(() => expect(mocks.saveAttempt).toHaveBeenCalledTimes(2))
    expect(element.shadowRoot!.querySelector('.english-practice-submitted-writing p')?.textContent).toBe('A different answer.')
    expect(mocks.assess.mock.calls.map(([input]) => input.essay)).toEqual(['First answer.', 'A different answer.'])
    expect(mocks.saveAttempt.mock.calls.map(([, , , attempt]) => attempt.response)).toEqual(['First answer.', 'A different answer.'])
    expect(mocks.saveAttempt.mock.calls[0][3].promptId).toBe(mocks.saveAttempt.mock.calls[1][3].promptId)

    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submission button')!.click()
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('textarea')?.value).toBe(''))
    await vi.waitFor(() => expect(mocks.deleteDraft).toHaveBeenCalledWith(
      element.store, element.user, element.workspaceUrl, 'paragraph', expect.any(String)
    ))
  })

  it('keeps feedback and reports a failed attempt save when trying again', async () => {
    mocks.saveDraft.mockResolvedValue(undefined)
    mocks.saveAttempt.mockRejectedValue(new Error('Pod unavailable'))
    mocks.assess.mockResolvedValue({
      overallFeedback: 'Well done.',
      strengths: [],
      areasToImprove: [],
      paragraphFeedback: [],
      needsReview: false
    })

    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.endpoint = 'https://service.example'
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('textarea')?.disabled).toBe(false))
    const textarea = element.shadowRoot!.querySelector('textarea')!
    textarea.value = 'My response.'
    textarea.dispatchEvent(new Event('input'))
    await element.updateComplete
    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submit')!.click()
    await vi.waitFor(() => expect(element.shadowRoot?.textContent).toContain('Pod unavailable'))
    expect(element.shadowRoot!.querySelector('.english-practice-submitted-writing p')?.textContent).toBe('My response.')
    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submission button')!.click()
    await vi.waitFor(() => expect(mocks.saveAttempt).toHaveBeenCalledTimes(2))
    expect(element.shadowRoot!.textContent).toContain('Pod unavailable')
    expect(element.shadowRoot!.textContent).toContain('Well done.')
    expect(element.shadowRoot!.querySelector('textarea')).toBeNull()
  })

  it('shows actual rubric scores, evidence and next steps in paragraph feedback', async () => {
    mocks.saveDraft.mockResolvedValue(undefined)
    mocks.saveAttempt.mockImplementation(async (_store, _user, _workspace, attempt) => attempt)
    mocks.assess.mockResolvedValue({
      overallFeedback: 'Your paragraph makes a clear point.',
      strengths: ['Clear point'],
      areasToImprove: ['Explain your evidence'],
      criterionFeedback: [
        {
          criterion: 'Ideas and content: clear ideas',
          score: 3,
          maxScore: 5,
          assessment: 'Your point is clear.',
          evidence: 'A short quotation.',
          nextStep: 'Explain it.',
          exampleRevision: 'An example revision.'
        },
        {
          criterion: 'Structure',
          assessment: 'Your writing is organised.',
          evidence: '',
          nextStep: ''
        }
      ],
      nextChallenge: 'Develop another example.',
      paragraphFeedback: [],
      needsReview: false
    })

    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.endpoint = 'https://service.example'
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('textarea')?.disabled).toBe(false))
    const textarea = element.shadowRoot!.querySelector('textarea')!
    textarea.value = 'My paragraph.'
    textarea.dispatchEvent(new Event('input'))
    await element.updateComplete
    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submit')!.click()
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('.paragraph-feedback-rubric')).not.toBeNull())
    const root = element.shadowRoot!
    expect(root.querySelector('.paragraph-feedback-score')?.getAttribute('aria-label')).toBe('Average score 60 out of 100, based on 1 scored area')
    expect(root.querySelectorAll('.paragraph-feedback-criterion')).toHaveLength(2)
    expect(root.querySelectorAll('.paragraph-feedback-criterion progress')).toHaveLength(1)
    expect(root.querySelector<HTMLProgressElement>('.paragraph-feedback-criterion progress')?.value).toBe(3)
    expect(root.textContent).toContain('A short quotation.')
    expect(root.textContent).toContain('Explain it.')
    expect(root.textContent).toContain('An example revision.')
    expect(root.textContent).toContain('Develop another example.')
    element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submission button')!.click()
    await vi.waitFor(() => expect(element.shadowRoot?.querySelector('textarea')?.value).toBe(''))
    await vi.waitFor(() => expect(mocks.saveDraft).toHaveBeenLastCalledWith(
      element.store, element.user, element.workspaceUrl, expect.objectContaining({ response: '' })
    ))
  })

  it('sends only one request when submit is clicked repeatedly while the draft is saving', async () => {
    let finishSave!: () => void
    mocks.saveDraft.mockImplementationOnce(() => new Promise<void>(resolve => { finishSave = resolve }))
    mocks.assess.mockRejectedValue(new Error('Feedback unavailable'))

    const element = document.createElement('questionaire-english-practice') as EnglishPractice
    element.endpoint = 'https://service.example'
    element.store = {} as LiveStore
    element.user = sym('https://pod.example/profile#me')
    element.workspaceUrl = 'https://pod.example/workspace/'
    document.body.append(element)
    await element.updateComplete
    await vi.waitFor(() => {
      expect(element.shadowRoot?.querySelector('textarea')?.disabled).toBe(false)
    })
    const textarea = element.shadowRoot!.querySelector('textarea')!
    textarea.value = 'My response.'
    textarea.dispatchEvent(new Event('input'))
    await element.updateComplete

    const submit = element.shadowRoot!.querySelector<HTMLButtonElement>('.english-paragraph-submit')!
    submit.click()
    submit.click()
    await vi.waitFor(() => expect(mocks.saveDraft).toHaveBeenCalledTimes(1))
    finishSave()
    await vi.waitFor(() => expect(mocks.assess).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(element.shadowRoot?.textContent).toContain('Feedback unavailable'))
    expect(textarea.value).toBe('My response.')
  })
})
