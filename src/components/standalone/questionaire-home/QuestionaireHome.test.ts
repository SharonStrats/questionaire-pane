// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Fetcher, graph, Namespace, sym, UpdateManager } from 'rdflib'
import QuestionaireHome from './QuestionaireHome'
import QuestionaireResultsPage from './QuestionaireResultsPage'
import QuestionaireStudyModules, { type OpenStudyModuleStep, type SaveStudyModuleRequest } from './study-module/QuestionaireStudyModules'
import StudyModuleReadingDialog from './study-module/StudyModuleReadingDialog'
import type MathPractice from '../math/MathPractice'

const styleText = readFileSync(resolve(process.cwd(), 'src/components/standalone/questionaire-home/QuestionaireHome.styles.css'), 'utf8')

afterEach(() => { document.body.replaceChildren() })

function entries (count: number) {
  return Array.from({ length: count }, (_, index) => ({
    subject: sym(`https://pod.example/questionnaires/quiz-${index}.ttl`),
    title: `Quiz ${index + 1}`,
    description: '',
    kind: 'quiz' as const,
    questionCount: 3,
    indexes: { public: false, private: false }
  }))
}

function questionnaireEntry (index: number) {
  return {
    subject: sym(`https://pod.example/questionnaires/questionnaire-${index}.ttl`),
    title: `Questionnaire ${index + 1}`,
    description: '',
    kind: 'survey' as const,
    questionCount: 4,
    indexes: { public: false, private: false }
  }
}

type LitTestElement = HTMLElement & { updateComplete: Promise<boolean> }

async function renderedHomeSection (element: QuestionaireHome, tag = 'questionaire-home-overview') {
  await element.updateComplete
  const section = element.shadowRoot!.querySelector<LitTestElement>(tag)!
  await section.updateComplete
  await Promise.all(Array.from(section.querySelectorAll<LitTestElement>(
    'questionaire-take-section, questionaire-study-cards-section, questionaire-file-library, questionaire-writing-practice'
  ), child => child.updateComplete))
  return section
}

async function renderedInbox (element: QuestionaireHome): Promise<LitTestElement> {
  const inbox = element.shadowRoot!.querySelector('questionaire-inbox-page') as LitTestElement
  await inbox.updateComplete
  await Promise.all(Array.from(inbox.querySelectorAll('questionaire-inbox-item')).map(item =>
    (item as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete
  ))
  return inbox
}

it('saves edited builder fields, retries failures, and exposes actions for the published version', async () => {
  if (!('attachInternals' in HTMLElement.prototype)) {
    Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
      configurable: true,
      value: () => ({ setFormValue: vi.fn(), setValidity: vi.fn(), form: null })
    })
  }
  const modules = new QuestionaireStudyModules()
  const resource = sym('https://pod.example/module/index.ttl')
  const module = {
    resource, folderUrl: 'https://pod.example/module/', title: 'Essay module', description: '',
    status: 'Draft', requireOrder: true,
    steps: [{ resource: sym('https://pod.example/read.md'), id: 'read', title: 'Reading', position: 1, completionRule: 'opened' as const }]
  }
  modules.creator = true
  modules.modules = [module]
  document.body.append(modules)
  modules.beginEdit(module)
  await modules.updateComplete
  const root = modules.shadowRoot!
  const button = (label: string) => Array.from(root.querySelectorAll('button')).find(item => item.textContent?.trim() === label)!
  expect(button('Save draft').disabled).toBe(true)
  const change = (selector: string, value: string) => {
    const field = root.querySelector<HTMLTextAreaElement>(selector)!
    field.value = value
    field.dispatchEvent(new Event('input'))
  }
  change('[data-module-description]', 'Read and discuss the text.')
  change('[data-module-learning-goal]', 'Support an argument.')
  await modules.updateComplete
  expect(button('Save draft').disabled).toBe(false)
  expect(button('Publish module').disabled).toBe(true)

  const requests: SaveStudyModuleRequest[] = []
  modules.addEventListener('questionaire-home-create-study-module', event => {
    requests.push((event as CustomEvent<SaveStudyModuleRequest>).detail)
  })
  button('Save draft').click()
  expect(requests[0]).toMatchObject({ title: module.title, description: 'Read and discuss the text.', learningGoal: 'Support an argument.' })
  requests[0].onError(new Error('Save failed.'))
  await modules.updateComplete
  expect(root.querySelector('[role=alert]')).not.toBeNull()
  button('Save draft').click()
  const saved = { ...module, description: requests[1].description, learningGoal: requests[1].learningGoal }
  modules.modules = [saved]
  requests[1].onSaved(saved)
  await modules.updateComplete
  expect(button('Save draft').disabled).toBe(true)
  expect(button('Publish module').disabled).toBe(false)
  modules.modules = [{ ...saved, status: 'Published', publishedResource: sym('https://pod.example/module/published/v1/index.ttl') }]
  await modules.updateComplete
  expect(button('Assign study task').disabled).toBe(false)
  expect(button('Manage access').disabled).toBe(false)
})

it('opens the exact reading resource through the learner-step event, not the questionnaire editor event', async () => {
  const modules = new QuestionaireStudyModules()
  const resource = sym('https://pod.example/notes/Animal%20Farm.md')
  modules.modules = [{
    resource: sym('https://pod.example/modules/animal-farm/index.ttl'),
    folderUrl: 'https://pod.example/modules/animal-farm/',
    title: 'Animal Farm',
    description: '',
    status: 'Published',
    requireOrder: true,
    steps: [{ resource, id: 'reading', title: 'Read the notes', position: 1, completionRule: 'opened' }]
  }]
  document.body.append(modules)
  await modules.updateComplete
  const open = vi.fn<(event: Event) => void>()
  const edit = vi.fn()
  document.body.addEventListener('questionaire-home-open-study-module-step', open, { once: true })
  modules.addEventListener('questionaire-home-open', edit)
  modules.shadowRoot!.querySelector<HTMLButtonElement>('.questionaire-study-module-card-actions button:last-child')!.click()
  await modules.updateComplete
  const browse = modules.shadowRoot!.querySelector('questionaire-study-module-browse') as LitTestElement
  await browse.updateComplete
  const next = browse.shadowRoot!.querySelector<HTMLButtonElement>('.step-action')!
  expect(next.textContent).toContain('Up next')
  next.click()
  const event = open.mock.calls[0]?.[0] as CustomEvent<OpenStudyModuleStep> | undefined
  expect(event?.detail.step.resource.uri).toBe(resource.uri)
  expect(edit).not.toHaveBeenCalled()
})

it('opens the Study Module browse page without automatically opening its next step', async () => {
  const modules = new QuestionaireStudyModules()
  modules.modules = [{
    resource: sym('https://pod.example/modules/writing/index.ttl'),
    folderUrl: 'https://pod.example/modules/writing/',
    title: 'Writing module',
    description: '',
    status: 'Published',
    requireOrder: true,
    steps: [{
      resource: sym('https://pod.example/Paragraph%20Practice/strongexample.ttl'),
      id: 'paragraph',
      title: 'Strong example',
      position: 1,
      completionRule: 'submitted'
    }]
  }]
  document.body.append(modules)
  await modules.updateComplete
  const open = vi.fn()
  document.body.addEventListener('questionaire-home-open-study-module-step', open)

  modules.shadowRoot!.querySelector<HTMLButtonElement>('.questionaire-study-module-card-actions button')!.click()
  await modules.updateComplete

  expect(modules.shadowRoot!.querySelector('questionaire-study-module-browse')).not.toBeNull()
  expect(open).not.toHaveBeenCalled()
})

it('shows Retake for completed quizzes and locks every later incomplete step', async () => {
  const modules = new QuestionaireStudyModules()
  const quiz = sym('https://pod.example/questionnaires/quiz-1.ttl')
  const reading = sym('https://pod.example/notes/reading.md')
  const laterQuiz = sym('https://pod.example/questionnaires/quiz-2.ttl')
  modules.entries = [
    { subject: quiz, title: 'Completed quiz', description: '', kind: 'quiz', questionCount: 2, indexes: { public: false, private: false } },
    { subject: laterQuiz, title: 'Later quiz', description: '', kind: 'quiz', questionCount: 2, indexes: { public: false, private: false } }
  ]
  modules.documents = [{ resource: reading, title: 'Next reading', folder: 'https://pod.example/notes/', mediaType: 'text/markdown' }]
  const moduleResource = sym('https://pod.example/modules/ordered/index.ttl')
  modules.modules = [{
    resource: moduleResource,
    folderUrl: 'https://pod.example/modules/ordered/',
    title: 'Ordered module',
    description: '',
    status: 'Published',
    requireOrder: true,
    steps: [
      { resource: quiz, id: 'quiz-1', title: 'Completed quiz', position: 1, completionRule: 'submitted' },
      { resource: reading, id: 'reading', title: 'Next reading', position: 2, completionRule: 'opened' },
      { resource: laterQuiz, id: 'quiz-2', title: 'Later quiz', position: 3, completionRule: 'submitted' }
    ]
  }]
  modules.progress = { [moduleResource.uri]: {
    moduleUri: moduleResource.uri,
    progressDocument: sym('https://pod.example/progress.ttl'),
    completedSteps: ['quiz-1']
  } }
  document.body.append(modules)
  await modules.updateComplete
  modules.shadowRoot!.querySelector<HTMLButtonElement>('.questionaire-study-module-card-actions button:last-child')!.click()
  await modules.updateComplete
  const browse = modules.shadowRoot!.querySelector('questionaire-study-module-browse') as LitTestElement
  await browse.updateComplete

  const actions = Array.from(browse.shadowRoot!.querySelectorAll<HTMLElement>('.step-action'))
  expect(actions[0].textContent).toContain('Retake')
  expect(actions[1].textContent).toContain('Up next')
  expect(browse.shadowRoot!.querySelectorAll('.step-status')).toHaveLength(1)
  expect(browse.shadowRoot!.querySelector('.step-status')?.textContent).toContain('Locked')
})

it('recognizes paragraph practice resources from their resource path and cleans generic filenames', async () => {
  const modules = new QuestionaireStudyModules()
  modules.modules = [{
    resource: sym('https://pod.example/modules/writing/index.ttl'),
    folderUrl: 'https://pod.example/modules/writing/',
    title: 'Writing module',
    description: '',
    status: 'Published',
    requireOrder: true,
    steps: [{
      resource: sym('https://pod.example/Paragraph%20Practice/strongexample.ttl'),
      id: 'paragraph',
      title: 'strongexample.ttl',
      position: 1,
      completionRule: 'submitted'
    }]
  }]
  document.body.append(modules)
  await modules.updateComplete
  modules.shadowRoot!.querySelector<HTMLButtonElement>('.questionaire-study-module-card-actions button:last-child')!.click()
  await modules.updateComplete
  const browse = modules.shadowRoot!.querySelector('questionaire-study-module-browse') as LitTestElement
  await browse.updateComplete

  expect(browse.shadowRoot!.querySelector('h3')?.textContent).toBe('Strongexample')
  expect(browse.shadowRoot!.querySelector('.step-card footer')?.textContent).toContain('Paragraph')
})

it('keeps Next task disabled after a failed save and allows navigation after retrying', async () => {
  const dialog = new StudyModuleReadingDialog()
  dialog.onMarkRead = vi.fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error('The Pod refused the save.'))
    .mockResolvedValueOnce(undefined)
  dialog.onNextTask = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('The quiz is unavailable.'))
  document.body.append(dialog)
  await dialog.updateComplete
  const [, mark, next] = Array.from(dialog.shadowRoot!.querySelectorAll<HTMLElement>('solid-ui-dialog-footer solid-ui-button'))

  mark.click()
  await vi.waitFor(() => expect(dialog.shadowRoot!.querySelector('[role=alert]')?.textContent).toBe('The Pod refused the save.'))
  expect(next.hasAttribute('disabled')).toBe(true)
  mark.click()
  await vi.waitFor(() => expect(next.hasAttribute('disabled')).toBe(false))
  next.click()
  await vi.waitFor(() => expect(dialog.shadowRoot!.querySelector('[role=alert]')?.textContent).toBe('The quiz is unavailable.'))
  expect(dialog.isConnected).toBe(true)
  expect(next.hasAttribute('disabled')).toBe(false)
})

describe('questionnaire results loading', () => {
  it('shows a spinner and status until the saved attempt list is ready', async () => {
    const store = graph()
    const pim = Namespace('http://www.w3.org/ns/pim/space#')
    store.add(sym('https://pod.example/profile#me'), pim('storage'), sym('https://pod.example/'), sym('https://pod.example/profile'))
    const fetcher = new Fetcher(store)
    let finishLoading!: (response: Response) => void
    const pending = new Promise<Response>(resolve => { finishLoading = resolve })
    const load = vi.spyOn(fetcher, 'load').mockImplementation(() => pending)
    vi.spyOn(fetcher, '_fetch').mockResolvedValue(new Response(null, { status: 201 }))
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 404 }))
    const results = new QuestionaireResultsPage()
    results.user = sym('https://pod.example/profile#me')
    results.store = Object.assign(store, { fetcher, updater: new UpdateManager(store) })
    document.body.append(results)
    await results.updateComplete

    const status = results.shadowRoot!.querySelector('[role="status"]')
    expect(status?.textContent).toContain('Loading saved quiz results')
    expect(status?.querySelector('solid-ui-spinner')).not.toBeNull()
    expect(results.shadowRoot!.querySelector('[aria-busy="true"]')).not.toBeNull()

    finishLoading(new Response())
    await vi.waitFor(() => {
      expect(results.shadowRoot!.textContent).toContain('No saved quiz results yet.')
      expect(results.shadowRoot!.querySelector('solid-ui-spinner')).toBeNull()
      expect(results.shadowRoot!.querySelector('[aria-busy="true"]')).toBeNull()
    })
    load.mockRestore()
    fetch.mockRestore()
  })
})

describe('questionnaire home quiz list', () => {
  it('shows preparation status while takeable quizzes are loading', async () => {
    const element = new QuestionaireHome()
    element.loadingCreatedQuizzes = true
    document.body.append(element)
    await element.updateComplete

    const status = element.shadowRoot!.querySelector('[role="status"]')
    expect(status?.textContent).toContain('Preparing your Questionnaires workspace')
    expect(status?.querySelector('solid-ui-spinner')).not.toBeNull()
    expect(element.shadowRoot!.querySelector('questionaire-home-empty-state')).toBeNull()
  })

  it('uses ghost Solid UI buttons for mobile header icon actions', async () => {
    const element = new QuestionaireHome()
    document.body.append(element)
    await element.updateComplete

    const iconButtons = element.shadowRoot!.querySelectorAll('solid-ui-button.questionaire-home-header-icon, solid-ui-button.questionaire-home-pod-button')
    expect(iconButtons).toHaveLength(4)
    expect(Array.from(iconButtons).every(button => button.getAttribute('variant') === 'ghost')).toBe(true)
    expect(styleText).toMatch(/\.questionaire-home-header-icon\s*\{[^}]*width:\s*42px;[^}]*height:\s*42px/s)
    expect(styleText).toMatch(/\.questionaire-home-pod-button\s*\{[^}]*width:\s*42px;[^}]*height:\s*42px/s)
  })

  it('shows all quizzes when See all is selected', async () => {
    const element = new QuestionaireHome()
    element.entries = entries(8)
    element.publishedEntries = element.entries
    document.body.append(element)
    await renderedHomeSection(element)

    expect(element.shadowRoot!.querySelectorAll('.questionaire-home-take-card')).toHaveLength(6)
    const seeAll = Array.from(element.shadowRoot!.querySelectorAll('button'))
      .find(button => button.textContent?.includes('See all'))
    expect(seeAll).toBeDefined()

    seeAll!.click()
    await element.updateComplete

    expect(element.shadowRoot!.querySelectorAll('.questionaire-home-take-card')).toHaveLength(8)
    expect(element.shadowRoot!.textContent).not.toContain('See all')
  })

  it('places Study Crew above the quiz section on Home', async () => {
    const element = new QuestionaireHome()
    element.entries = entries(1)
    document.body.append(element)
    const overview = await renderedHomeSection(element)

    const content = overview.querySelector('.questionaire-home-overview-content')!
    const crewIndex = Array.from(content.children).findIndex(child => child.matches('.questionaire-home-lower-grid'))
    const quizIndex = Array.from(content.children).findIndex(child => child.matches('questionaire-take-section'))

    expect(crewIndex).toBeGreaterThanOrEqual(0)
    expect(quizIndex).toBeGreaterThan(crewIndex)
  })

  it('keeps the questionnaire library out of My Learning Home', async () => {
    const element = new QuestionaireHome()
    element.entries = [...entries(1), questionnaireEntry(0)]
    document.body.append(element)
    const overview = await renderedHomeSection(element)

    expect(overview.querySelector('questionaire-file-library')).toBeNull()
    expect(overview.textContent).not.toContain('questionnaires')
  })

  it('does not show surveys in My Learning Home', async () => {
    const element = new QuestionaireHome()
    const survey = questionnaireEntry(0)
    element.entries = [entries(1)[0], survey]
    element.publishedEntries = [entries(1)[0], survey]
    document.body.append(element)
    const overview = await renderedHomeSection(element)

    expect(overview.textContent).not.toContain('Surveys to take')
  })

  it('includes stored shared quizzes with owned published quizzes', async () => {
    const element = new QuestionaireHome()
    const ownedQuiz = entries(1)[0]
    element.entries = [ownedQuiz]
    element.publishedEntries = [ownedQuiz]
    element.sharedEntries = [
      {
        ...entries(1)[0],
        subject: sym('https://pod.example/questionnaires/shared-quiz.ttl'),
        title: 'Stored shared quiz',
        notification: sym('https://pod.example/inbox/shared-quiz'),
        sharedBy: { uri: 'https://pod.example/profile#me', label: 'Alice' },
        stored: true
      },
      {
        ...entries(1)[0],
        subject: sym('https://pod.example/questionnaires/pending-quiz.ttl'),
        title: 'Pending shared quiz',
        notification: sym('https://pod.example/inbox/pending-quiz'),
        sharedBy: { uri: 'https://pod.example/profile#me', label: 'Alice' },
        stored: false
      }
    ]
    document.body.append(element)
    await renderedHomeSection(element)

    expect(element.shadowRoot!.textContent).toContain('Stored shared quiz')
    expect(element.shadowRoot!.textContent).not.toContain('Pending shared quiz')
    expect(element.shadowRoot!.querySelectorAll('.questionaire-home-take-card')).toHaveLength(2)
  })

  it('disables Add all while shared items are being added', async () => {
    const element = new QuestionaireHome()
    element.sharedEntries = [{
      ...entries(1)[0],
      notification: sym('https://pod.example/inbox/shared-quiz'),
      sharedBy: { uri: 'https://pod.example/profile#me', label: 'Alice' },
      stored: false
    }]
    element.addingShared = true
    document.body.append(element)
    await element.updateComplete

    const actions = element.shadowRoot!.querySelector('questionaire-home-access-actions') as HTMLElement & {
      updateComplete: Promise<boolean>
    }
    await actions.updateComplete
    const addAll = actions.querySelector('button')

    expect(addAll?.disabled).toBe(true)
    expect(addAll?.textContent?.trim()).toBe('Adding…')
  })

  it('lists only published versions in Quizzes to take', async () => {
    const element = new QuestionaireHome()
    const quiz = (uri: string, title: string) => ({ ...entries(1)[0], subject: sym(uri), title })
    element.entries = [
      quiz('https://pod.example/Chemistry/index.ttl#this', 'Chemistry source'),
      quiz('https://pod.example/Draft/index.ttl#this', 'Unpublished draft')
    ]
    element.publishedEntries = [quiz('https://pod.example/Chemistry/published/v3/index.ttl#this', 'Chemistry v3')]
    document.body.append(element)
    await renderedHomeSection(element)

    const takeSection = element.shadowRoot!.querySelector('.questionaire-home-take-section')
    expect(takeSection?.querySelector('h2')?.textContent).toContain('1')
    expect(takeSection?.textContent).toContain('Chemistry v3')
    expect(takeSection?.textContent).not.toContain('Chemistry source')
    expect(takeSection?.textContent).not.toContain('Unpublished draft')
  })

  it('shows only published quizzes in My quizzes', async () => {
    const element = new QuestionaireHome()
    element.entries = entries(8)
    element.publishedEntries = element.entries.slice(0, 2)
    document.body.append(element)
    await renderedHomeSection(element)

    expect(element.shadowRoot!.querySelector('.questionaire-home-take-section h2')?.textContent).toContain('2')

    Array.from(element.shadowRoot!.querySelectorAll<HTMLButtonElement>('.questionaire-home-sidebar-item'))
      .find(button => button.textContent?.includes('My quizzes'))?.click()
    await renderedHomeSection(element, 'questionaire-my-quizzes')

    expect(element.shadowRoot!.querySelectorAll('.questionaire-home-take-card')).toHaveLength(2)
  })

  it('opens the My Writing Practice library from the learning sidebar', async () => {
    const element = new QuestionaireHome()
    document.body.append(element)
    await element.updateComplete

    const sidebar = element.shadowRoot!.querySelector('questionaire-sidebar')!
    sidebar.dispatchEvent(new CustomEvent('questionaire-sidebar-select', {
      bubbles: true,
      composed: true,
      detail: { nav: 'writing-practice' }
    }))
    await renderedHomeSection(element, 'questionaire-writing-practice')

    expect(element.shadowRoot!.querySelector('h1')?.textContent).toBe('My Writing Practice')
    expect(element.shadowRoot!.querySelector('#paragraph-practice-heading')?.textContent).toBe('Paragraph Practice')
    expect(element.shadowRoot!.querySelector('#essay-practice-heading')?.textContent).toBe('Essay Practice')
  })

  it('handles selections dispatched by the mobile sidebar menu', async () => {
    const element = new QuestionaireHome()
    document.body.append(element)
    await element.updateComplete

    const sidebar = element.shadowRoot!.querySelector('questionaire-sidebar')!
    const studyModulesItem = Array.from(sidebar.querySelectorAll('questionaire-sidebar-item'))
      .find(item => (item as HTMLElement & { nav: string }).nav === 'study-modules')!
    studyModulesItem.dispatchEvent(new CustomEvent('solid-ui-select', {
      bubbles: true,
      composed: true
    }))
    await element.updateComplete

    expect(element.shadowRoot!.querySelector('questionaire-study-modules')).not.toBeNull()
  })

  it('opens Math after Study Modules in the learning sidebar and mobile menu', async () => {
    const element = new QuestionaireHome()
    element.workspaceUrl = 'https://pod.example/a/Questionnaires/'
    document.body.append(element)
    await element.updateComplete
    const root = element.shadowRoot!
    const nav = root.querySelector('.questionaire-home-sidebar-nav')!
    const group = nav.querySelector('[role=group][aria-label=Math]')!
    await Promise.all(Array.from(nav.querySelectorAll<LitTestElement>('questionaire-sidebar-item'), item => item.updateComplete))
    const button = group.querySelector('button')!
    expect(group.previousElementSibling?.textContent).toContain('My Study Modules')
    expect(button.querySelector('icon-lucide-calculator')).not.toBeNull()

    button.click()
    const math = await renderedHomeSection(element, 'questionaire-math')
    expect(math.shadowRoot?.querySelector('h1')?.textContent).toBe('Math Practice')
    expect((math as MathPractice).workspaceUrl).toBe(element.workspaceUrl)
    expect(button.getAttribute('aria-current')).toBe('page')

    nav.querySelector('button')!.click()
    await element.updateComplete
    expect(root.querySelector('questionaire-math')).toBeNull()
    const mobileItems = root.querySelectorAll('solid-ui-menu.questionaire-home-mobile-menu > questionaire-sidebar-item')
    const mobileMath = Array.from(mobileItems).find(item => (item as HTMLElement & { nav: string }).nav === 'math')!
    mobileMath.dispatchEvent(new CustomEvent('solid-ui-select', { bubbles: true, composed: true }))
    await renderedHomeSection(element, 'questionaire-math')
  })

  it('dispatches the selected writing practice type from the create buttons', async () => {
    const element = new QuestionaireHome()
    const events: unknown[] = []
    element.addEventListener('questionaire-home-create-writing-practice', event => {
      events.push((event as CustomEvent).detail)
    })
    document.body.append(element)
    await element.updateComplete
    const sidebar = element.shadowRoot!.querySelector('questionaire-sidebar')!
    sidebar.dispatchEvent(new CustomEvent('questionaire-sidebar-select', {
      bubbles: true,
      composed: true,
      detail: { nav: 'writing-practice' }
    }))
    await renderedHomeSection(element, 'questionaire-writing-practice')

    Array.from(element.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      '.questionaire-writing-practice-actions .questionaire-home-button'
    )).find(button => button.textContent?.includes('Create Paragraph'))!.click()
    expect(events).toEqual([{ practiceType: 'paragraph' }])
  })

  it('does not expose surveys in Content Studio yet', async () => {
    const element = new QuestionaireHome()
    element.entries = [...entries(1), questionnaireEntry(0)]
    element.publishedEntries = [questionnaireEntry(0)]
    document.body.append(element)
    await element.updateComplete

    const sidebar = element.shadowRoot!.querySelector('questionaire-sidebar')!
    sidebar.dispatchEvent(new CustomEvent('questionaire-sidebar-area-select', {
      bubbles: true,
      composed: true,
      detail: 'content'
    }))
    await element.updateComplete
    await (sidebar as LitTestElement).updateComplete

    expect(Array.from(sidebar.querySelectorAll<HTMLButtonElement>('.questionaire-home-sidebar-item'))
      .find(button => button.textContent?.includes('Surveys'))).toBeUndefined()
  })

  it('shows all editable questionnaires separately from surveys', async () => {
    const element = new QuestionaireHome()
    element.entries = [...entries(1), questionnaireEntry(0)]
    document.body.append(element)
    await element.updateComplete

    const sidebar = element.shadowRoot!.querySelector('questionaire-sidebar')!
    sidebar.dispatchEvent(new CustomEvent('questionaire-sidebar-area-select', {
      bubbles: true,
      composed: true,
      detail: 'content'
    }))
    await element.updateComplete
    await (sidebar as LitTestElement).updateComplete

    const questionnairesNav = Array.from(sidebar.querySelectorAll<HTMLButtonElement>('.questionaire-home-sidebar-item'))
      .find(button => button.textContent?.includes('Questionnaires'))
    questionnairesNav!.click()
    await renderedHomeSection(element, 'questionaire-my-questionnaires')

    expect(element.shadowRoot!.textContent).toContain('My questionnaires')
    expect(element.shadowRoot!.textContent).toContain('Quiz 1')
    expect(element.shadowRoot!.textContent).toContain('Questionnaire 1')
    expect(element.shadowRoot!.textContent).not.toContain('Create Survey')
  })

  it('does not show the obsolete Grade 9 access request banner', async () => {
    const element = new QuestionaireHome()
    document.body.append(element)
    await element.updateComplete

    expect(element.shadowRoot!.textContent).not.toContain('Need access to Grade 9 Chemistry quizzes?')
    expect(element.shadowRoot!.querySelector('.questionaire-home-access-request')).toBeNull()
  })

  it('uses row actions to open chats and save quiz or study-card shares', async () => {
    const element = new QuestionaireHome()
    element.section = 'shared'
    element.chatInboxNotifications = [{
      uri: 'https://pod.example/inbox/chat',
      conversationId: 'conversation-1',
      sender: 'Alice',
      created: '2026-01-01T00:00:00Z',
      message: 'Hello',
      notificationId: 'chat-1',
      read: false
    }]
    element.sharedEntries = [{
      ...entries(1)[0],
      notification: sym('https://pod.example/inbox/quiz'),
      notificationId: 'quiz-1',
      sharedBy: { uri: 'https://pod.example/profile#me', label: 'Alice' },
      read: false,
      stored: false
    }]
    element.sharedStudyDecks = [{
      uri: 'https://pod.example/study-deck',
      title: 'Biology cards',
      cardCount: 12,
      notification: sym('https://pod.example/inbox/study-deck'),
      notificationId: 'deck-1',
      sharedBy: { uri: 'https://pod.example/profile#me', label: 'Alice' },
      read: false,
      stored: false
    }]
    element.accessRequestNotifications = [{
      uri: 'https://pod.example/inbox/access-request',
      requesterWebId: 'https://requester.example/profile/card#me',
      resourceKey: 'grade-9',
      resourceLabel: 'Grade 9 Chemistry',
      notificationId: 'access-request-1',
      created: '2026-01-01T00:00:00Z',
      read: false
    }]
    document.body.append(element)
    await element.updateComplete
    const inbox = await renderedInbox(element)

    const actions = inbox.querySelectorAll('.questionaire-home-inbox-item-action')
    expect(Array.from(actions).map(action => action.getAttribute('aria-label'))).toEqual(expect.arrayContaining([
      'Open chat',
      'Add quiz to My quizzes',
      'Save study cards',
      'Copy WebID'
    ]))
    expect(actions).toHaveLength(4)
    expect(element.shadowRoot!.querySelectorAll('icon-lucide-mail-open')).toHaveLength(1)
    expect(element.shadowRoot!.querySelectorAll('icon-lucide-list-plus')).toHaveLength(2)
    expect(element.shadowRoot!.querySelectorAll('icon-lucide-clipboard-plus')).toHaveLength(1)
  })

  it('orders inbox items newest first and keeps acknowledged items in history', async () => {
    const element = new QuestionaireHome()
    element.section = 'shared'
    element.chatInboxNotifications = [{
      uri: 'https://pod.example/inbox/chat',
      conversationId: 'conversation-1',
      sender: 'Alice',
      created: '2026-02-02T00:00:00Z',
      message: 'New message',
      notificationId: 'chat-1',
      read: false
    }]
    element.sharedEntries = [
      {
        ...entries(1)[0],
        notification: sym('https://pod.example/inbox/older-quiz'),
        notificationId: 'quiz-older',
        created: '2026-02-01T00:00:00Z',
        sharedBy: { uri: 'https://pod.example/profile#me', label: 'Alice' },
        read: false,
        stored: false
      },
      {
        ...entries(1)[0],
        subject: sym('https://pod.example/questionnaires/acknowledged.ttl'),
        title: 'Acknowledged quiz',
        notification: sym('https://pod.example/inbox/acknowledged-quiz'),
        notificationId: 'quiz-acknowledged',
        created: '2026-01-01T00:00:00Z',
        sharedBy: { uri: 'https://pod.example/profile#me', label: 'Alice' },
        read: true,
        stored: false
      }
    ]
    document.body.append(element)
    await element.updateComplete
    const inbox = await renderedInbox(element)

    const itemTitles = () => Array.from(
      inbox.querySelectorAll('.questionaire-home-inbox-item strong')
    ).map(item => item.textContent?.trim())
    expect(itemTitles()).toEqual(['New message', 'Quiz 1'])

    inbox.querySelector<HTMLButtonElement>('[role="tab"]:nth-child(2)')!.click()
    await inbox.updateComplete
    await Promise.all(Array.from(inbox.querySelectorAll('questionaire-inbox-item')).map(item =>
      (item as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete
    ))

    expect(itemTitles()).toEqual(['Acknowledged quiz'])
  })

  it('does not acknowledge an item just by selecting it', async () => {
    const element = new QuestionaireHome()
    element.section = 'shared'
    element.sharedEntries = [{
      ...entries(1)[0],
      notification: sym('https://pod.example/inbox/quiz'),
      notificationId: 'quiz-1',
      created: '2026-02-02T00:00:00Z',
      sharedBy: { uri: 'https://pod.example/profile#me', label: 'Alice' },
      read: false,
      stored: false
    }]
    document.body.append(element)
    await element.updateComplete
    const inbox = await renderedInbox(element)

    const events: string[] = []
    element.addEventListener('questionaire-home-mark-notification-read', () => events.push('acknowledge'))
    inbox.querySelector<HTMLButtonElement>('.questionaire-home-inbox-item-select')!.click()
    await inbox.updateComplete
    expect(events).toEqual([])

    const detail = inbox.querySelector('questionaire-inbox-detail') as HTMLElement & {
      shadowRoot: ShadowRoot
      updateComplete: Promise<boolean>
    }
    await detail.updateComplete
    detail.shadowRoot.querySelector<HTMLElement>('solid-ui-button[aria-label="Acknowledge"]')?.click()
    expect(events).toEqual(['acknowledge'])
    expect(detail.shadowRoot.querySelector('solid-ui-button[aria-label="Remove from inbox"]')).toBeTruthy()
  })

  it('puts the chat inviter in the summary instead of a large heading', async () => {
    const element = new QuestionaireHome()
    element.section = 'shared'
    element.chatInboxNotifications = [{
      uri: 'https://pod.example/inbox/chat',
      conversationId: 'conversation-1',
      sender: 'Dimitri',
      created: '2026-02-02T00:00:00Z',
      message: 'You have been invited to a chat.',
      notificationId: 'chat-1',
      read: false
    }]
    document.body.append(element)
    await element.updateComplete
    const inbox = await renderedInbox(element)
    const detail = inbox.querySelector('questionaire-inbox-detail') as HTMLElement & {
      shadowRoot: ShadowRoot
      updateComplete: Promise<boolean>
    }
    await detail.updateComplete

    expect(detail.shadowRoot.querySelector('h2')).toBeNull()
    expect(detail.shadowRoot.querySelector('blockquote')?.textContent).toBe('Dimitri has invited you to a chat.')
  })

  it('shows the requester message without exposing the WebID in the access detail card', async () => {
    const element = new QuestionaireHome()
    element.section = 'shared'
    element.accessRequestNotifications = [{
      uri: 'https://pod.example/inbox/access-request',
      requesterWebId: 'https://pod.example/profile/card#sophia',
      resourceKey: 'grade-9',
      resourceLabel: 'Grade 9 Chemistry',
      notificationId: 'access-request-1',
      created: '2026-02-02T00:00:00Z',
      read: false
    }]
    document.body.append(element)
    await element.updateComplete
    const inbox = await renderedInbox(element)
    const detail = inbox.querySelector('questionaire-inbox-detail') as HTMLElement & {
      shadowRoot: ShadowRoot
      updateComplete: Promise<boolean>
    }
    await detail.updateComplete

    expect(detail.shadowRoot.querySelector('.request-message-card')?.textContent)
      .toContain('Sophia requests viewer access to this quiz collection.')
    expect(detail.shadowRoot.querySelector('.request-message-card')?.textContent)
      .not.toContain('https://pod.example/profile/card#sophia')
    expect(detail.shadowRoot.querySelector('.webid-card')).toBeNull()
  })

  it('updates the Inbox unread message total when chat notifications are removed', async () => {
    const element = new QuestionaireHome()
    element.section = 'shared'
    element.chatInboxNotifications = [{
      uri: 'https://pod.example/inbox/chat-1',
      conversationId: 'conversation-1',
      sender: 'https://pod.example/alice/profile/card#me',
      created: '2026-02-02T00:00:00Z',
      message: 'First message',
      notificationId: 'chat-1',
      read: false
    }, {
      uri: 'https://pod.example/inbox/chat-2',
      conversationId: 'conversation-2',
      sender: 'https://pod.example/bob/profile/card#me',
      created: '2026-02-01T00:00:00Z',
      message: 'Second message',
      notificationId: 'chat-2',
      read: true
    }]
    element.chatInboxUnread = 99
    document.body.append(element)
    await element.updateComplete

    const inbox = element.shadowRoot!.querySelector('questionaire-inbox-page') as HTMLElement & { messageCount: number }
    expect(inbox.messageCount).toBe(1)
    expect((element.shadowRoot!.querySelector('questionaire-sidebar') as HTMLElement & { unreadCount: number }).unreadCount).toBe(1)
    expect((element.shadowRoot!.querySelector('questionaire-home-header') as HTMLElement & { inboxCount: number }).inboxCount).toBe(1)

    element.chatInboxNotifications = element.chatInboxNotifications.slice(1)
    await element.updateComplete

    expect(inbox.messageCount).toBe(0)
  })

  it('counts all recent Inbox items in the Inbox message summary', async () => {
    const element = new QuestionaireHome()
    element.section = 'shared'
    element.chatInboxNotifications = [{
      uri: 'https://pod.example/inbox/chat-1',
      conversationId: 'conversation-1',
      sender: 'https://pod.example/alice/profile/card#me',
      created: '2026-02-02T00:00:00Z',
      message: 'A new message',
      notificationId: 'chat-1',
      read: false
    }]
    element.sharedEntries = [{
      subject: sym('https://pod.example/shared/quiz-1/index.ttl'),
      title: 'Shared quiz',
      description: '',
      kind: 'quiz',
      questionCount: 3,
      indexes: { public: false, private: false },
      stored: false,
      read: false,
      notification: sym('https://pod.example/inbox/quiz-1'),
      sharedBy: { uri: 'https://pod.example/alice/profile#me', label: 'Alice' }
    }]
    element.sharedStudyDecks = [{
      uri: 'https://pod.example/study-decks/deck-1/index.ttl',
      title: 'Shared cards',
      cardCount: 3,
      stored: false,
      read: false,
      notification: sym('https://pod.example/inbox/deck-1'),
      sharedBy: { uri: 'https://pod.example/alice/profile#me', label: 'Alice' }
    }]
    document.body.append(element)
    await element.updateComplete

    const inbox = element.shadowRoot!.querySelector('questionaire-inbox-page') as HTMLElement & { messageCount: number }
    expect(inbox.messageCount).toBe(3)
    expect((element.shadowRoot!.querySelector('questionaire-sidebar') as HTMLElement & { unreadCount: number }).unreadCount).toBe(3)
    expect((element.shadowRoot!.querySelector('questionaire-home-header') as HTMLElement & { inboxCount: number }).inboxCount).toBe(3)
  })

  it('shows sharing actions only for owned quizzes and study cards', async () => {
    const element = new QuestionaireHome()
    const ownedQuiz = entries(1)[0]
    element.entries = [ownedQuiz]
    element.publishedEntries = [ownedQuiz]
    element.studyDecks = [{
      uri: 'https://pod.example/study-decks/owned/index.ttl',
      title: 'Owned cards',
      cardCount: 4,
      completedCardCount: 0,
      owned: true
    }]
    document.body.append(element)
    await renderedHomeSection(element)

    expect(element.shadowRoot!.querySelector('[aria-label="Share Quiz 1"]')).toBeTruthy()
    expect(element.shadowRoot!.querySelector('[aria-label="Share Owned cards"]')).toBeTruthy()
  })

  it('uses the same text close control for the Inbox panel as Friends', async () => {
    const element = new QuestionaireHome()
    element.chatInboxNotifications = [{
      uri: 'https://pod.example/inbox/chat',
      conversationId: 'conversation-1',
      sender: 'https://pod.example/profile#alice',
      created: '2026-01-01T00:00:00Z',
      message: 'You have been invited to a chat.',
      notificationId: 'chat-1',
      read: false
    }]
    element.chatConversations = [{
      id: 'conversation-1',
      title: 'Study chat',
      creatorWebId: 'https://pod.example/profile#alice',
      participantWebIds: ['https://pod.example/profile#alice'],
      participantNames: ['Maya'],
      messages: [{
        id: 'message-1',
        senderWebId: 'https://pod.example/profile#alice',
        recipientWebId: 'https://pod.example/profile#sharon',
        senderName: 'Maya',
        content: 'Want to try Planet power together?',
        timestamp: 1
      }],
      updatedAt: 1
    }]
    document.body.append(element)
    await element.updateComplete

    const inboxButton = element.shadowRoot!.querySelector<HTMLElement>('solid-ui-button[aria-label^="Open inbox"]')
    inboxButton!.click()
    await element.updateComplete

    const close = element.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="Close inbox"]')
    expect(close?.textContent?.trim()).toBe('×')
    expect(element.shadowRoot!.textContent).toContain('Maya invited you to chat')
    expect(element.shadowRoot!.textContent).toContain('Want to try Planet power together?')
  })
})
