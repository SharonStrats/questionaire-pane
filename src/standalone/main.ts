import { html } from 'lit'
import { authn, authSession, solidLogicSingleton, store as solidStore } from 'solid-logic'
import { Namespace, sym, type LiveStore, type NamedNode } from 'rdflib'
import { ns, showDialog, utils } from 'solid-ui'
import 'solid-ui/components/account'
import 'solid-ui/components/button'
import 'solid-ui/components/provider'
import 'solid-ui/theme.css'
import '~icons/lucide/arrow-left'
import questionairePane from '../index'
import { configureQuizAiService } from '../service/quizAiService'
import { readWorkspaceCatalog, recordWorkspaceCatalogChange, writeWorkspaceCatalog } from '../service/workspaceCatalog'
import {
  createWritingPracticeResource,
  loadEnglishPracticeAttempts,
  loadWritingPracticeResources
} from '../service/englishPracticePersistence'
import type { EnglishPracticeAttempt, EnglishPracticeType } from '../service/englishPracticePersistence'
import { createStudyModule, deduplicateStudyModules, loadStudyModule, loadStudyModules, publishStudyModule, storeAssignedStudyModule, updateStudyModule, type StudyModuleEntry } from '../service/studyModulePersistence'
import { storeSharedDocument } from '../service/workspaceDocuments'
import { loadStudyLearningProgress, studyDeckMetrics } from '../service/studyLearningProgress'
import { showPokemonLevelUp } from '../components/standalone/pokemon-level-up/PokemonLevelUpDialog'
import PokemonCelebration from '../components/standalone/pokemon-celebration/PokemonCelebration'
import StudyPlannerAddDialog from '../components/standalone/study-planner/StudyPlannerAddDialog'
import { getAppServicesEndpoint } from './quizSidecarConfig'
import '../components/provider/QuestionaireProvider'
import '../components/create/main-view/MainView'
import '../components/take/main-view/MainView'
import type QuestionaireHome from '../components/standalone/questionaire-home'
import '../components/standalone/questionaire-home'
import type { AssignStudyModuleRequest, OpenStudyModuleStep, PublishStudyModuleRequest, SaveStudyModuleRequest } from '../components/standalone/questionaire-home/study-module/QuestionaireStudyModules'
import StudyModuleReadingDialog from '../components/standalone/questionaire-home/study-module/StudyModuleReadingDialog'
import '../components/standalone/live-quiz/LiveQuiz'
import '../components/standalone/live-quiz/LiveStudyCards'
import '../components/standalone/english-practice/EnglishPractice'
import '../components/standalone/sentence-workshop/SentenceWorkshopPractice'
import '../questionairePane.css'
import './standalone.css'
import { isHttpUrl, loginReturnPath, parseStandaloneUrl } from './url'
import { getStandaloneLoginIssuer } from './accountLinks'
import { printContent, printResource } from './printable'
import PodContainerPickerDialog, { type CreationFormat } from './PodContainerPickerDialog'
import {
  addToTypeIndex,
  crawlQuestionnaireContainers,
  discoverInboxQuestionnaireAccessRequests,
  discoverInboxSharedQuestionnaires,
  discoverInboxSharedStudyDecks,
  findQuestionnaireWorkspace,
  ensureQuestionnaireWorkspace,
  entriesFromSubjects,
  isPublishedQuestionnaire,
  discoverSharedQuestionnaires,
  loadQuestionnaireMetrics,
  loadResource,
  loadStoredQuestionnaireUris,
  loadStoredStudyDeckUris,
  loadTypeIndexes,
  ownPublishedQuestionnaires,
  publishedQuestionnaireForTake,
  questionnaireAccessContainerUri,
  questionnaireClass,
  questionnairesInWorkspace,
  storeSharedQuestionnaire,
  storeSharedStudyDeck,
  type SharedStudyDeckEntry,
  type QuestionnaireEntry,
  type QuestionnaireIndexStatus,
  type SharedQuestionnaireEntry
} from './library'
import { deleteInboxNotification } from '../service/inboxNotifications'
import {
  hasUndeferredPokemonChoice,
  loadPokemonProgress,
  quizAveragesFromProgress,
  resumeDeferredPokemonChoices
} from '../service/pokemonProgress'
import PodQuestionnaireDialog from './PodQuestionnaireDialog'
import PodFileDialog from './PodFileDialog'
import { addFriend, loadFriendSummaries, personLabel, removeFriend, type FriendSummary } from '../service/socialFriends'
import { FriendChatClient } from '../service/friendChatClient'
import type FriendChatDialog from '../components/standalone/friend-chat/FriendChatDialog'
import '../components/standalone/friend-chat/FriendChatDialog'
import QuestionnaireAccessControlModal from '../components/standalone/questionnaire-access-control/AccessControlModal'
import QuestionnaireAccessSelectionDialog from '../components/standalone/questionnaire-access/QuestionnaireAccessSelectionDialog'
import { loadChatInboxNotifications, sendChatInboxNotifications, type ChatInboxNotification } from '../service/chatNotifications'
import { markInboxNotificationRead } from '../service/inboxNotifications'
import { loadStudyTaskAssignments, type StudyTaskAssignment } from '../service/studyTaskNotifications'
import { mathPracticeModuleFromResource, mathPracticeQuestionCountFromResource, mathPracticeTablesFromResource, type MathPracticeModule } from '../service/mathAssignments'
import type { WorkspaceDocument } from '../service/workspaceDocuments'
import { loadStudyTracker, saveStudyTracker } from '../service/studyTrackerPersistence'
import './welcome'
import './questionnaire'
import './live-quiz'
import './english-practice'
import './app'
import type StandalonePageHeader from './page-header'
import './page-header'
import WorkspaceConsentDialog from './WorkspaceConsentDialog'
import { renderStudyDeck } from './studyCards'
import { renderDocumentGeneration } from './documentGeneration'
import { userFacingError, userFacingMessage } from '../utils/errorHandling'
import type QuestionaireStandaloneApp from './app'
import './app'

declare global {
  interface Window {
    SolidLogic?: {
      authSession: typeof authSession
    }
  }
}

const store = solidStore as LiveStore
let friendChatClient: FriendChatClient | undefined
let friendChatDialog: FriendChatDialog | undefined
let unsubscribeChatHome: (() => void) | undefined
let activeStudyModuleStep: { resources: string[], complete: () => Promise<void> } | undefined

function studyModuleResourceIdentity (uri: string): string {
  const url = new URL(uri)
  url.hash = ''
  url.search = ''
  url.pathname = url.pathname.replace(/\/index\.ttl\/?$/i, '/').replace(/\/+$/, '/')
  return url.href
}

function sameStudyModuleResource (left: string, right: string): boolean {
  try {
    return left === right || studyModuleResourceIdentity(left) === studyModuleResourceIdentity(right)
  } catch {
    return left === right
  }
}

function setChatFriends (friends: FriendSummary[]): void {
  friendChatClient?.setFriends(friends)
  if (friendChatDialog) {
    friendChatDialog.friends = friends
    friendChatDialog.requestUpdate()
  }
}
const app = document.querySelector<QuestionaireStandaloneApp>('#app')!
const loginReturnUrlKey = 'questionaire-pane:login-return-url'
const authRestoreTimeoutMs = 10_000

app.addEventListener('questionaire-take-review-visibility', (event) => {
  const { visible } = (event as CustomEvent<{ visible: boolean }>).detail
  document.querySelector<HTMLElement>('#PageHeader')?.toggleAttribute('hidden', visible)
})
app.addEventListener('questionaire-standalone-home', () => {
  activeStudyModuleStep = undefined
  returnToHome()
})
app.addEventListener('questionaire-pokemon-celebration', event => {
  const detail = (event as CustomEvent<{
    progress: import('../service/pokemonProgress').PokemonProgress
    percentage: number
    headline?: string
    message?: string
  }>).detail
  if (!detail?.progress) return
  const celebration = new PokemonCelebration()
  celebration.progress = detail.progress
  celebration.percentage = detail.percentage
  if (detail.headline) celebration.headline = detail.headline
  if (detail.message) celebration.message = detail.message
  document.body.append(celebration)
})
const completeActiveStudyModuleStep = async (event: Event) => {
  const pending = activeStudyModuleStep
  const { resource } = (event as CustomEvent<{ resource?: string }>).detail
  if (!pending || !resource || !pending.resources.some(candidate => sameStudyModuleResource(candidate, resource))) return
  try {
    await pending.complete()
    if (activeStudyModuleStep === pending) activeStudyModuleStep = undefined
  } catch (error) {
    message(error instanceof Error ? error.message : 'Unable to save Study Module progress.', 'error')
  }
}
app.addEventListener('questionaire-take-submitted', completeActiveStudyModuleStep)
app.addEventListener('questionaire-english-practice-submitted', completeActiveStudyModuleStep)
app.addEventListener('questionaire-math-practice-submitted', completeActiveStudyModuleStep)
app.addEventListener('questionaire-standalone-area-select', event => {
  const area = (event as CustomEvent<'learning' | 'content'>).detail
  const applyArea = (): boolean => {
    const home = app.querySelector<QuestionaireHome>('questionaire-home')
    if (!home) return false
    home.selectArea(area)
    return true
  }

  if (applyArea()) return
  const me = authn.currentUser()
  if (me) void renderLibrary(me).then(() => {
    applyArea()
  })
})

app.addEventListener('questionaire-standalone-catalog-select', () => {
  const showCatalog = (): boolean => {
    const home = app.querySelector<QuestionaireHome>('questionaire-home')
    if (!home) return false
    home.showCatalog()
    return true
  }

  if (showCatalog()) return
  const me = authn.currentUser()
  if (me) void renderLibrary(me).then(() => {
    showCatalog()
  })
})

function getQuizGameEndpoint (): string {
  const configured = import.meta.env.VITE_QUIZ_GAME_ENDPOINT?.trim()
  if (configured) return configured
  if (import.meta.env.DEV && ['localhost', '127.0.0.1'].includes(window.location.hostname)) {
    return 'http://localhost:5100'
  }
  return window.location.origin
}

function getQuizAppServicesEndpoint (): string {
  const configured = getAppServicesEndpoint({
    dev: import.meta.env.DEV,
    appServicesEndpoint: import.meta.env.VITE_SOLID_APP_SERVICES_ENDPOINT,
    legacySidecarEndpoint: import.meta.env.VITE_QUIZ_SIDECAR_ENDPOINT
  })
  if (configured && (!import.meta.env.DEV || ['localhost', '127.0.0.1'].includes(window.location.hostname))) {
    return configured
  }
  return window.location.origin
}

window.SolidLogic = { authSession }

function configureLoginIssuer (): void {
  const currentIssuer = window.localStorage.getItem('loginIssuer')
  const issuer = getStandaloneLoginIssuer(window.location, currentIssuer, import.meta.env.VITE_LOGIN_ISSUER)
  if (issuer && issuer !== currentIssuer) {
    window.localStorage.setItem('loginIssuer', issuer)
  }
}

function configureQuizSidecar (): void {
  const endpoint = getQuizAppServicesEndpoint()
  if (endpoint) {
    configureQuizAiService({
      sidecarEndpoint: endpoint,
      quizImportEndpoint: import.meta.env.VITE_QUIZ_IMPORT_ENDPOINT?.trim() || undefined
    })
  }
}

function isOAuthCallback (url: URL): boolean {
  return ['code', 'state', 'iss'].some(parameter => url.searchParams.has(parameter))
}

function rememberLoginReturnUrl (): void {
  const url = new URL(window.location.href)
  if (!isOAuthCallback(url) && (url.searchParams.has('base') || url.searchParams.has('baseUrl') || url.searchParams.has('subject'))) {
    window.localStorage.setItem(loginReturnUrlKey, url.href)
  }
}

function restoreLoginReturnUrl (): void {
  const callbackUrl = new URL(window.location.href)
  if (!isOAuthCallback(callbackUrl)) return

  const returnUrl = window.localStorage.getItem(loginReturnUrlKey)
  window.localStorage.removeItem(loginReturnUrlKey)
  if (!returnUrl) return

  history.replaceState(null, document.title, loginReturnPath(returnUrl, window.location.origin))
}

configureLoginIssuer()
configureQuizSidecar()

function message (text: string, kind: 'info' | 'error' = 'info'): void {
  app.classList.remove('app-home', 'app-loading', 'app-welcome')
  app.showView('message', html`<p class=${kind}>${text}</p>`)
}

function setPageHeaderHidden (hidden: boolean): void {
  document.querySelector<StandalonePageHeader>('#PageHeader')?.toggleAttribute('hidden', hidden)
}

function renderWelcome (): void {
  ensurePageHeaderProvider()
  setPageHeaderHidden(false)
  app.classList.remove('app-home', 'app-loading')
  app.classList.add('app-welcome')
  app.showView('welcome', html`<questionaire-standalone-welcome-view></questionaire-standalone-welcome-view>`)
}

function parseEnglishPracticeResource (uri: string): { practiceType: 'paragraph' | 'essay', promptId: string } | undefined {
  const match = uri.match(/\/english-practice\/drafts\/(paragraph|essay)-([^/]+)\.ttl$/)
  if (match) return { practiceType: match[1] as 'paragraph' | 'essay', promptId: match[2] }
  try {
    const segments = decodeURIComponent(new URL(uri).pathname)
      .split('/')
      .filter(Boolean)
      .map(segment => segment.trim().toLocaleLowerCase())
    const practiceType = segments.includes('paragraph practice')
      ? 'paragraph'
      : segments.includes('essay practice') ? 'essay' : undefined
    if (practiceType && /\.ttl$/i.test(segments[segments.length - 1] ?? '')) {
      return { practiceType, promptId: practiceType === 'paragraph' ? 'custom-paragraph' : 'custom' }
    }
  } catch {
    return undefined
  }
  return undefined
}


async function checkUserWithoutBlockingStartup (): Promise<void> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      authn.checkUser(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Authentication restore timed out.')), authRestoreTimeoutMs)
      })
    ])
  } catch (error) {
    console.warn('Unable to restore the previous Solid session during startup.', error)
  } finally {
    if (timeout) clearTimeout(timeout)
  }
}


interface PodContainer {
  url: string
  label: string
}

interface StudyDeckSummary {
  uri: string
  title: string
  cardCount: number
  completedCardCount: number
  score?: number
  owned: boolean
}

type CachedStudyDeckSummary = Omit<StudyDeckSummary, 'owned'> & { owned?: boolean }

interface HomeMetadataCache {
  savedAt: number
  publishedEntries: Array<Omit<QuestionnaireEntry, 'subject'> & { subject: string }>
  studyDecks: CachedStudyDeckSummary[]
}

const homeMetadataCacheVersion = 1
const homeMetadataCacheMaxAge = 7 * 24 * 60 * 60 * 1000

function homeMetadataCacheKey (me: NamedNode): string {
  return `questionaire-home-metadata-v${homeMetadataCacheVersion}:${me.uri}`
}

function readHomeMetadataCache (me: NamedNode): HomeMetadataCache | undefined {
  try {
    const raw = localStorage.getItem(homeMetadataCacheKey(me))
    if (!raw) return undefined
    const cached = JSON.parse(raw) as HomeMetadataCache
    if (!Number.isFinite(cached.savedAt) || Date.now() - cached.savedAt > homeMetadataCacheMaxAge) return undefined
    if (!Array.isArray(cached.publishedEntries) || !Array.isArray(cached.studyDecks)) return undefined
    return cached
  } catch {
    return undefined
  }
}

function writeHomeMetadataCache (
  me: NamedNode,
  publishedEntries: QuestionnaireEntry[],
  studyDecks: CachedStudyDeckSummary[]
): void {
  try {
    const cached: HomeMetadataCache = {
      savedAt: Date.now(),
      publishedEntries: publishedEntries.map(entry => ({ ...entry, subject: entry.subject.uri })),
      studyDecks
    }
    localStorage.setItem(homeMetadataCacheKey(me), JSON.stringify(cached))
  } catch {
    // Browser storage can be unavailable or full; the Pod remains authoritative.
  }
}

function fileTitle (filename: string): string {
  return filename.replace(/\.[^.]+$/, '') || 'Generated study cards'
}

function escapeHtml (value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', [String.fromCharCode(34)]: '&quot;', [String.fromCharCode(39)]: '&#39;'
  })[character]!)
}

const storagePredicate = sym('http://www.w3.org/ns/pim/space#storage')
const pim = Namespace('http://www.w3.org/ns/pim/space#')
const ldp = Namespace('http://www.w3.org/ns/ldp#')
function containerLabel (url: string): string {
  const path = new URL(url).pathname.replace(/\/+$/, '')
  return decodeURIComponent(path.split('/').pop() || new URL(url).host)
}

async function loadContainerChildren (url: string): Promise<PodContainer[]> {
  if (!store.fetcher) throw new Error('Unable to browse your Pod: no Solid fetcher is available.')
  const container = sym(url)
  await loadResource(store, container)
  const children = store.each(container, ldp('contains'))
    .filter((term): term is NamedNode => term.termType === 'NamedNode')
    .filter(term => term.uri.endsWith('/'))
    .map(term => ({ url: term.uri, label: containerLabel(term.uri) }))
  return children.sort((left, right) => left.label.localeCompare(right.label))
}

async function findStorageContainer (me: NamedNode): Promise<string | undefined> {
  if (!store.fetcher) return undefined
  await loadResource(store, me)
  const storage = store.any(me, storagePredicate)
  return storage?.termType === 'NamedNode' ? (storage as NamedNode).uri : undefined
}

const quizVocabulary = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')

async function loadStudyDecks (
  workspaceUrl: string,
  user: NamedNode,
  options: { loadProgress?: boolean } = {}
): Promise<StudyDeckSummary[]> {
  let folders: PodContainer[]
  try {
    folders = await loadContainerChildren(`${workspaceUrl.replace(/\/+$/, '')}/study-decks/`)
  } catch (error) {
    const failure = error as { status?: number, response?: { status?: number } }
    if (failure.status === 404 || failure.response?.status === 404) return []
    throw error
  }
  const ownedDeckUris = new Set(folders.map(folder => `${folder.url.replace(/\/+$/, '')}/index.ttl`))
  const deckUris = new Set(ownedDeckUris)
  if (workspaceUrl) {
    for (const uri of await loadStoredStudyDeckUris(store, workspaceUrl)) deckUris.add(uri)
  }
  const summaries = await Promise.all([...deckUris].map(async uri => {
    const segments = uri.split('/').filter(Boolean)
    const folderLabel = segments[segments.length - 2] ?? 'Study cards'
    let title: string
    let cardUris: string[]
    try {
      await store.fetcher?.load(sym(uri))
      const deck = sym(`${uri}#deck`)
      title = store.any(deck, quizVocabulary('name'))?.value || folderLabel
      const cardTerms = store.each(deck, quizVocabulary('studyCard'))
      const cards = cardTerms.filter((card): card is NamedNode => card.termType === 'NamedNode')
      if (cards.length !== cardTerms.length) throw new Error('The deck contains an invalid study-card reference.')
      cardUris = cards.map(card => card.uri)
    } catch (error) {
      if (!ownedDeckUris.has(uri)) {
        throw new Error(`Unable to load shared study cards at ${uri}: ${error instanceof Error ? error.message : String(error)}`)
      }
      return undefined
    }
    const progress = options.loadProgress === false
      ? undefined
      : await loadStudyLearningProgress(store, user, workspaceUrl, uri)
    return {
      uri,
      title,
      cardCount: cardUris.length,
      owned: ownedDeckUris.has(uri),
      ...(progress ? studyDeckMetrics(progress, cardUris) : { completedCardCount: 0 })
    }
  }))
  return summaries
    .filter((deck): deck is StudyDeckSummary => deck !== undefined)
    .sort((left, right) => left.title.localeCompare(right.title))
}


async function renderContainerPicker (
  me: NamedNode,
  initialUrl: string | undefined,
  format: CreationFormat = 'quiz',
  writingPracticeType: EnglishPracticeType = 'paragraph'
): Promise<void> {
  const storageUrl = initialUrl || await findStorageContainer(me)
  if (!storageUrl) throw new Error('Your Pod profile does not advertise a storage container.')

  const dialog = new PodContainerPickerDialog()
  dialog.store = store
  dialog.storageUrl = storageUrl
  dialog.format = format
  dialog.onCreate = (baseUrl: string, name: string, selectedFormat: CreationFormat) =>
    selectedFormat === 'writing-practice'
      ? createWritingPractice(baseUrl, me, name, writingPracticeType)
      : selectedFormat === 'study-module'
        ? Promise.reject(new Error('Study Modules use location selection instead of direct creation.'))
        : createQuestionnaire(baseUrl, me, name, selectedFormat)
  dialog.onClose = () => dialog.remove()
  document.body.appendChild(dialog)
}

async function renderStudyModuleContainerPicker (
  me: NamedNode,
  initialUrl: string,
  onSelectLocation: (baseUrl: string, name: string) => Promise<void>
): Promise<void> {
  const storageUrl = initialUrl || await findStorageContainer(me)
  if (!storageUrl) throw new Error('Your Pod profile does not advertise a storage container.')

  const dialog = new PodContainerPickerDialog()
  dialog.store = store
  dialog.storageUrl = storageUrl
  dialog.format = 'study-module'
  dialog.onSelectLocation = onSelectLocation
  dialog.onClose = () => dialog.remove()
  document.body.appendChild(dialog)
}

async function openStorageFileDialog (me: NamedNode): Promise<void> {
  const storageUrl = await findStorageContainer(me)
  if (!storageUrl) throw new Error('Your Pod profile does not advertise a storage container.')
  const dialog = new PodFileDialog()
  dialog.store = store
  dialog.storageUrl = storageUrl
  dialog.onSelect = (uri: string) => {
    void openSubject(uri).catch(error => {
      message(error instanceof Error ? error.message : 'Unable to open the selected file.', 'error')
    })
  }
  dialog.onClose = () => dialog.remove()
  document.body.appendChild(dialog)
}

function returnToHome (): void {
  if (app.restorePreviousView()) {
    if (app.currentViewKey === 'library') {
      setPageHeaderHidden(true)
      app.classList.add('app-home')
    }
    return
  }
  const me = authn.currentUser()
  if (me) {
    void renderLibrary(me)
  } else {
    renderWelcome()
  }
}

function showQuestionnaire (subject: NamedNode, warning = '', replaceCurrent = false): void {
  ensurePageHeaderProvider()
  setPageHeaderHidden(false)
  app.classList.remove('app-home', 'app-loading', 'app-welcome')
  const view = html`<questionaire-standalone-questionnaire .subject=${subject} .warning=${warning}></questionaire-standalone-questionnaire>`
  if (replaceCurrent) {
    app.replaceView('questionnaire', view)
  } else {
    app.showView('questionnaire', view, app.currentViewKey === 'library')
  }
}

function showQuestionnaireLoading (): void {
  ensurePageHeaderProvider()
  setPageHeaderHidden(false)
  app.classList.remove('app-home', 'app-welcome')
  app.classList.add('app-loading')
  app.showView('questionnaire-loading', html`
    <div class="page-loading" role="status" aria-live="polite">
      <span class="page-loading-spinner" aria-hidden="true"></span>
      <p>Loading questionnaire…</p>
    </div>
  `, app.currentViewKey === 'library')
}

async function openSubject (uri: string): Promise<void> {
  if (!isHttpUrl(uri)) throw new Error('The subject must be an HTTP(S) URL.')
  const subject = sym(uri)
  if (!store.fetcher) throw new Error('Unable to load questionnaire: no Solid fetcher is available.')
  showQuestionnaireLoading()
  await loadResource(store, subject)
  showQuestionnaire(subject, '', true)
}

async function openQuestionnaireDialog (me: NamedNode): Promise<void> {
  const advertisedStorage = store.any(me, storagePredicate) as NamedNode | undefined
  const storageUrl = advertisedStorage?.termType === 'NamedNode'
    ? advertisedStorage.uri
    : await findStorageContainer(me)
  if (!storageUrl) throw new Error('Your Pod profile does not advertise a storage container.')
  const dialog = new PodQuestionnaireDialog()
  dialog.store = store
  dialog.storageUrl = storageUrl
  dialog.onSelect = (subject: NamedNode) => {
    void openSubject(subject.uri).catch(error => message(error instanceof Error ? error.message : 'Unable to open questionnaire.', 'error'))
  }
  dialog.onClose = () => dialog.remove()
  document.body.appendChild(dialog)
}

async function openSharedSubject (uri: string): Promise<void> {
  if (!isHttpUrl(uri)) throw new Error('The subject must be an HTTP(S) URL.')
  const subject = sym(uri)
  if (!store.fetcher) throw new Error('Unable to load questionnaire: no Solid fetcher is available.')
  showQuestionnaireLoading()
  await loadResource(store, subject)
  showQuestionnaire(await publishedQuestionnaireForTake(store, subject), '', true)
}

async function openStudyModuleResource (me: NamedNode, detail: OpenStudyModuleStep): Promise<void> {
  const { module, step, onComplete, isComplete, retake = false } = detail
  const { resource } = step
  if (!isHttpUrl(resource.uri)) throw new Error('The resource must be an HTTP(S) URL.')
  const trackCompletion = (activity: NamedNode, requiresSubmission = step.completionRule === 'submitted') => {
    if (requiresSubmission) {
      activeStudyModuleStep = {
        resources: [activity.uri, resource.uri],
        complete: () => onComplete(step)
      }
    } else {
      onComplete(step).catch(error => {
        message(error instanceof Error ? error.message : 'Unable to save Study Module progress.', 'error')
      })
    }
  }
  const stepIndex = module.steps.findIndex(candidate => candidate.id === step.id)
  const nextStep = stepIndex >= 0 ? module.steps[stepIndex + 1] : undefined
  const mathModule = mathPracticeModuleFromResource(resource)
  if (mathModule) {
    await loadResource(store, resource)
    await renderMathPractice(me, mathModule, mathPracticeQuestionCountFromResource(store, resource) ?? 10,
      mathPracticeTablesFromResource(store, resource))
    const math = app.querySelector<HTMLElement & { activityResource?: NamedNode }>('questionaire-math')
    if (math) math.activityResource = resource
    if (app.currentViewKey !== 'math-practice') throw new Error('Unable to open the Math Practice activity.')
    if (step.completionRule === 'opened') await onComplete(step)
    else trackCompletion(resource)
    return
  }
  const practice = parseEnglishPracticeResource(resource.uri)
  if (practice) {
    await loadResource(store, resource)
    const prompt = store.anyValue(
      sym(`${resource.uri}#this`),
      quizVocabulary('prompt'),
      undefined,
      resource
    ) ?? step.title
    await renderEnglishPractice(me, practice.practiceType, practice.promptId, prompt, undefined, undefined, false,
      resource, retake, practice.practiceType === 'paragraph' && isComplete(step) && !retake)
    if (app.currentViewKey !== 'english-practice') throw new Error('Unable to open the writing activity.')
    trackCompletion(resource)
    return
  }

  const url = new URL(resource.uri)
  const isFolder = url.pathname.endsWith('/') && !url.search && !url.hash
  const rdfResource = isFolder ? sym(new URL('index.ttl', url).href)
    : /\.ttl$/i.test(url.pathname) || !/\.[^/]+$/.test(url.pathname) ? resource : undefined
  if (rdfResource) {
    try {
      await loadResource(store, rdfResource)
    } catch (error) {
      const failure = error as { status?: number, response?: { status?: number } }
      if (!isFolder || (failure.response?.status ?? failure.status) !== 404) throw error
    }
    const document = rdfResource.doc()
    const root = sym(`${document.uri}#this`)
    for (const subject of rdfResource.equals(root) ? [root] : [rdfResource, root]) {
      if (store.holds(subject, ns.rdf('type'), quizVocabulary('WritingPractice'), document)) {
        const type = store.anyValue(subject, quizVocabulary('practiceType'), undefined, document)
        if (type !== 'paragraph' && type !== 'essay') throw new Error('This writing practice has an invalid activity type.')
        const prompt = store.anyValue(subject, quizVocabulary('prompt'), undefined, document) ?? ''
        await renderEnglishPractice(me, type, type === 'paragraph' ? 'custom-paragraph' : 'custom',
          prompt, new URL('.', document.uri).href, undefined, false, document, retake,
          type === 'paragraph' && isComplete(step) && !retake)
        if (app.currentViewKey !== 'english-practice') throw new Error('Unable to open the writing activity.')
        trackCompletion(document)
        return
      }
      if (isPublishedQuestionnaire(store, subject) ||
        store.holds(subject, ns.rdf('type'), questionnaireClass, document)) {
        const published = await publishedQuestionnaireForTake(store, subject)
        showQuestionnaire(published)
        trackCompletion(published, true)
        return
      }
    }
  }

  if (!store.fetcher) throw new Error('No Solid fetcher is available.')
  const dialog = showDialog<StudyModuleReadingDialog>(StudyModuleReadingDialog, {
    props: {
      heading: step.title,
      source: resource.uri,
      loading: true,
      onOpenSource: () => { window.open(resource.uri, '_blank', 'noopener,noreferrer') },
      markedRead: isComplete(step),
      onMarkRead: step.completionRule === 'opened' ? () => onComplete(step) : undefined,
      onNextTask: nextStep
        ? () => openStudyModuleResource(me, { ...detail, step: nextStep })
        : undefined
    }
  })
  let reading: StudyModuleReadingDialog['reading']
  let previewError = ''
  try {
    const response = await store.fetcher.webOperation('GET', resource.doc().uri, {
      headers: { Accept: 'text/markdown, text/plain, */*;q=0.5' }
    })
    if (!response.ok) throw new Error(`Unable to preview this resource (HTTP ${response.status}).`)
    const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    const markdown = contentType === 'text/markdown' || /\.(md|markdown)$/i.test(url.pathname)
    if ((markdown || contentType === 'text/plain') && typeof response.responseText === 'string') {
      reading = { text: response.responseText, markdown }
    }
  } catch (error) {
    previewError = userFacingError(error, 'Unable to preview this resource.', 'Unable to preview this resource.')
  }
  dialog.reading = reading
  dialog.previewError = previewError
  dialog.loading = false
}

async function createQuestionnaire (
  baseUrl: string,
  me: NamedNode,
  name?: string,
  format: 'quiz' | 'survey' | 'learning-module' = 'quiz'
): Promise<void> {
  if (!isHttpUrl(baseUrl)) throw new Error('The base URL must be an HTTP(S) Pod container URL.')
  const containerUrl = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  const newBase = name ? `${containerUrl}${encodeURIComponent(name)}/` : containerUrl
  const created = await questionairePane.mintNew({
    session: { store }
  }, {
    newBase,
    title: name,
    me,
    format
  })
  if (!created?.newInstance) throw new Error('Unable to create the questionnaire.')
  await loadResource(store, created.newInstance)
  showQuestionnaire(created.newInstance)
  const [entry] = entriesFromSubjects(store, [created.newInstance], new Map())
  const catalogError = await recordWorkspaceCatalogChange(store, me, { entry })
  if (catalogError && app.currentViewKey === 'questionnaire') {
    app.view = html`<questionaire-standalone-questionnaire .subject=${created.newInstance} .warning=${catalogError}></questionaire-standalone-questionnaire>`
  }
}

async function createWritingPractice (
  baseUrl: string,
  me: NamedNode,
  name: string,
  practiceType: EnglishPracticeType
): Promise<void> {
  const created = await createWritingPracticeResource(store, me, baseUrl, name, practiceType)
  const catalogError = await recordWorkspaceCatalogChange(
    store, me,
    { writingPractice: { resource: created.resource, title: created.title, practiceType: created.practiceType } }
  )
  const home = app.querySelector<QuestionaireHome>('questionaire-home')
  if (home) {
    home.writingPracticeEntries = [
      ...home.writingPracticeEntries.filter(entry => entry.resource.uri !== created.resource.uri),
      {
        resource: created.resource,
        title: created.title,
        practiceType: created.practiceType
      }
    ].sort((left, right) => left.title.localeCompare(right.title))
  }
  await renderEnglishPractice(
    me,
    created.practiceType,
    created.practiceType === 'paragraph' ? 'custom-paragraph' : 'custom',
    '',
    created.folderUrl,
    undefined,
    false,
    created.resource
  )
  if (catalogError) message(catalogError, 'error')
}

function requestQuestionnaireWorkspaceConsent (): Promise<boolean> {
  return new Promise(resolve => {
    let settled = false
    const settle = (accepted: boolean) => {
      if (settled) return
      settled = true
      resolve(accepted)
    }
    showDialog(WorkspaceConsentDialog, {
      props: {
        onContinue: () => settle(true),
        onDecline: () => settle(false)
      },
      onClose: () => settle(false)
    })
  })
}

async function ensureQuestionnaireWorkspaceWithConsent (me: NamedNode): Promise<string | undefined> {
  const existing = await findQuestionnaireWorkspace(store, me)
  if (existing) {
    const catalog = await readWorkspaceCatalog(store, me, existing)
    if (catalog.exists) return existing
  }
  const accepted = await requestQuestionnaireWorkspaceConsent()
  if (!accepted) return undefined
  const workspace = existing ?? await ensureQuestionnaireWorkspace(store, me)
  const catalog = await readWorkspaceCatalog(store, me, workspace)
  if (!catalog.exists) {
    await writeWorkspaceCatalog(
      store,
      me,
      workspace,
      catalog,
      { entries: [], publishedEntries: [], writingPractice: [] },
      solidLogicSingleton.acl
    )
  }
  return workspace
}

function renderLiveQuiz (
  entry: { subject: NamedNode, title: string, questionCount: number },
  endpoint: string,
  ticketEndpoint: string
): void {
  setPageHeaderHidden(true)
  app.classList.add('app-home')
  app.showView(
    'live-quiz',
    html`
      <questionaire-standalone-live-quiz
        .endpoint=${endpoint}
        .ticketEndpoint=${ticketEndpoint}
        .store=${store}
        .subject=${entry.subject}
        .title=${entry.title}
        .questionCount=${entry.questionCount}
      ></questionaire-standalone-live-quiz>
    `,
    app.currentViewKey === 'library'
  )
}

async function renderEnglishPractice (
  me: NamedNode,
  initialPracticeType: 'paragraph' | 'essay',
  initialPromptId = '',
  initialPromptText = '',
  practiceFolderUrl?: string,
  initialAttempt?: EnglishPracticeAttempt,
  initialShowHistory = false,
  practiceResource?: NamedNode,
  initialRetake = false,
  initialReview = false
): Promise<void> {
  const workspaceUrl = practiceFolderUrl ?? await ensureQuestionnaireWorkspaceWithConsent(me)
  if (!workspaceUrl) {
    message('A Questionnaires workspace is required for English practice.')
    return
  }

  setPageHeaderHidden(true)
  app.classList.add('app-home')
  app.showView(
    'english-practice',
    html`
      <questionaire-standalone-english-practice
        .endpoint=${getAppServicesEndpoint({
          dev: import.meta.env.DEV,
          appServicesEndpoint: import.meta.env.VITE_SOLID_APP_SERVICES_ENDPOINT,
          legacySidecarEndpoint: import.meta.env.VITE_QUIZ_SIDECAR_ENDPOINT
        }) ?? ''}
        .store=${store}
        .user=${me}
        .workspaceUrl=${workspaceUrl}
        .practiceResource=${practiceResource}
        .initialPracticeType=${initialPracticeType}
        .initialPromptId=${initialPromptId}
        .initialPromptText=${initialPromptText}
        .initialAttempt=${initialAttempt}
        .initialShowHistory=${initialShowHistory}
        .initialRetake=${initialRetake}
        .initialReview=${initialReview}
      ></questionaire-standalone-english-practice>
    `,
    app.currentViewKey === 'library'
  )
}

async function renderMathPractice (
  me: NamedNode,
  module: MathPracticeModule,
  questionCount = 10,
  tables: readonly number[] = []
): Promise<void> {
  const workspaceUrl = await ensureQuestionnaireWorkspaceWithConsent(me)
  if (!workspaceUrl) {
    message('A Questionnaires workspace is required for Math Practice.')
    return
  }
  setPageHeaderHidden(true)
  app.classList.add('app-home')
  app.showView('math-practice', html`
    <questionaire-math .store=${store} .workspaceUrl=${workspaceUrl} .user=${me}
      .initialModule=${module} .initialQuestionCount=${questionCount} .initialTables=${tables}></questionaire-math>
  `, app.currentViewKey === 'library')
}

function renderSentenceWorkshop (): void {
  const endpoint = getAppServicesEndpoint({
    dev: import.meta.env.DEV,
    appServicesEndpoint: import.meta.env.VITE_SOLID_APP_SERVICES_ENDPOINT,
    legacySidecarEndpoint: import.meta.env.VITE_QUIZ_SIDECAR_ENDPOINT
  }) ?? ''
  setPageHeaderHidden(true)
  app.classList.add('app-home')
  app.showView(
    'sentence-workshop',
    html`
      <questionaire-standalone-sentence-workshop
        .endpoint=${endpoint}
        .grade=${10}
      ></questionaire-standalone-sentence-workshop>
    `,
    app.currentViewKey === 'library'
  )
}

async function renderLibrary (me: NamedNode): Promise<void> {
  setPageHeaderHidden(true)
  app.classList.remove('app-loading', 'app-welcome')
  app.classList.add('app-home')
  app.showView(
    'library',
    html`
      <questionaire-home
        .store=${store}
        .resultsUser=${me}
        .liveGameEndpoint=${getQuizGameEndpoint()}
        .publishedAccessReady=${false}
        .loadingCreatedQuizzes=${true}
      ></questionaire-home>
    `
  )
  await app.updateComplete
  const home = app.querySelector<QuestionaireHome>('questionaire-home')
  if (!home) throw new Error('Unable to render the questionnaire library.')
  home.friendCount = 0
  home.friends = []
  home.friendStatus = ''
  home.pokemonProgress = undefined
  home.quizAverages = {}
  home.studyDecks = []
  home.writingPracticeEntries = []
  home.writingPracticeAttempts = []
  home.sharedStudyDecks = []
  home.chatInboxNotifications = []
  home.chatConversations = []
  home.chatSenderNames = {}
  home.chatInboxUnread = 0
  home.addingShared = false
  home.publishedAccessReady = false
  home.loadingCreatedQuizzes = true
  home.loadingInbox = false
  const cachedHome = readHomeMetadataCache(me)
  if (cachedHome) {
    home.publishedEntries = cachedHome.publishedEntries.map(entry => ({
      ...entry,
      subject: sym(entry.subject)
    }))
    home.studyDecks = cachedHome.studyDecks
    if (import.meta.env.DEV) console.info('[questionaire-performance] home metadata cache: hit')
  }
  home.chatInboxStatus = ''
  home.accessRequestNotifications = []
  home.studyTaskNotifications = []
  let copiedRequesterWebId = ''
  if (friendChatClient?.webId !== me.uri) {
    friendChatClient?.disconnect()
    friendChatDialog?.remove()
    friendChatDialog = undefined
    friendChatClient = new FriendChatClient(me.uri, utils.label(me), getQuizGameEndpoint())
    friendChatClient.connect()
  }
  unsubscribeChatHome?.()
  unsubscribeChatHome = friendChatClient!.subscribe(snapshot => {
    home.chatUnread = Object.values(snapshot.unread).reduce((sum, value) => sum + value, 0)
    home.chatConversations = snapshot.conversations
  })
  let workspaceUrl = ''
  let inboxRefreshInFlight = false
  let inboxRefreshQueued = false
  const logPerformance = (label: string, startedAt: number): void => {
    if (import.meta.env.DEV) {
      performance.measure(`questionaire: ${label}`, { start: startedAt })
      console.info(`[questionaire-performance] ${label}: ${Math.round(performance.now() - startedAt)}ms`)
    }
  }
  let studyTaskWarningCount = 0
  const loadStudyTasksWithoutBlockingInbox = async (): Promise<StudyTaskAssignment[]> => {
    let timeout: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        loadStudyTaskAssignments(store, me, { onWarning: () => { studyTaskWarningCount += 1 } }),
        new Promise<StudyTaskAssignment[]>((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Study task notifications timed out while loading.')), 10000)
        })
      ])
    } finally {
      if (timeout) clearTimeout(timeout)
    }
  }
  const refreshInbox = (): void => {
    if (inboxRefreshInFlight) {
      inboxRefreshQueued = true
      return
    }
    inboxRefreshInFlight = true
    home.loadingInbox = true
    const startedAt = performance.now()
    home.chatInboxStatus = 'Refreshing inbox…'
    void (async () => {
      // Individual loaders report their own failures below.
      const [chatResult, accessRequestResult, questionnaireResult, deckResult, studyTaskResult, storedQuestionnaireResult, storedDeckResult] =
        await Promise.allSettled([
          loadChatInboxNotifications(store, me),
          discoverInboxQuestionnaireAccessRequests(store, me),
          discoverInboxSharedQuestionnaires(store, me),
          discoverInboxSharedStudyDecks(store, me),
          loadStudyTasksWithoutBlockingInbox(),
          workspaceUrl ? loadStoredQuestionnaireUris(store, workspaceUrl) : Promise.resolve(new Set<string>()),
          workspaceUrl ? loadStoredStudyDeckUris(store, workspaceUrl) : Promise.resolve(new Set<string>())
        ])
      const warnings: string[] = []
      if (studyTaskWarningCount) {
        warnings.push(`${studyTaskWarningCount} study task notification${studyTaskWarningCount === 1 ? '' : 's'} could not be loaded because a fetch request did not respond.`)
      }
      if (accessRequestResult.status === 'fulfilled') {
        home.accessRequestNotifications = accessRequestResult.value
      } else {
        warnings.push(accessRequestResult.reason instanceof Error
          ? accessRequestResult.reason.message
          : 'Unable to load questionnaire access requests.')
      }
      if (chatResult.status === 'fulfilled') {
        const { notifications, warnings: chatWarnings } = chatResult.value
        const latest = new Map<string, ChatInboxNotification>()
        notifications.forEach(item => { if (!latest.has(item.conversationId)) latest.set(item.conversationId, item) })
        home.chatInboxNotifications = [...latest.values()]
        home.chatSenderNames = Object.fromEntries([...latest.values()].map(item => [
          item.sender,
          personLabel(store, store.sym(item.sender))
        ]))
        home.chatInboxUnread = notifications.filter(item => !item.read).length
        warnings.push(...chatWarnings)
      } else {
        warnings.push(chatResult.reason instanceof Error ? chatResult.reason.message : 'Unable to load chat inbox notifications.')
      }
      if (studyTaskResult.status === 'fulfilled') {
        home.studyTaskNotifications = studyTaskResult.value
      } else {
        warnings.push(studyTaskResult.reason instanceof Error ? studyTaskResult.reason.message : 'Unable to load study task notifications.')
      }

      const publicEntries = home.sharedEntries.filter(entry => !entry.notification)
      if (questionnaireResult.status === 'fulfilled') {
        const stored = storedQuestionnaireResult.status === 'fulfilled' ? storedQuestionnaireResult.value : new Set<string>()
        if (storedQuestionnaireResult.status === 'rejected') {
          warnings.push(storedQuestionnaireResult.reason instanceof Error
            ? storedQuestionnaireResult.reason.message
            : 'Unable to load saved questionnaire references.')
        }
        const directEntries = questionnaireResult.value.map(entry => ({
          ...entry,
          stored: stored.has(entry.subject.uri)
        }))
        const merged = new Map<string, SharedQuestionnaireEntry>(directEntries.map(entry => [entry.subject.uri, entry]))
        publicEntries.forEach(entry => {
          const direct = merged.get(entry.subject.uri)
          merged.set(entry.subject.uri, direct
            ? {
                ...entry,
                stored: direct.stored,
                notification: direct.notification,
                notificationId: direct.notificationId,
                read: direct.read,
                unavailableReason: direct.unavailableReason
              }
            : entry)
        })
        home.sharedEntries = [...merged.values()]
      } else {
        warnings.push(questionnaireResult.reason instanceof Error
          ? questionnaireResult.reason.message
          : 'Unable to refresh shared questionnaires.')
      }

      if (deckResult.status === 'fulfilled') {
        const stored = storedDeckResult.status === 'fulfilled' ? storedDeckResult.value : new Set<string>()
        if (storedDeckResult.status === 'rejected') {
          warnings.push(storedDeckResult.reason instanceof Error
            ? storedDeckResult.reason.message
            : 'Unable to load saved study-card references.')
        }
        home.sharedStudyDecks = deckResult.value.map(entry => ({
          ...entry,
          stored: stored.has(entry.uri)
        }))
      } else {
        warnings.push(deckResult.reason instanceof Error ? deckResult.reason.message : 'Unable to refresh shared study cards.')
      }
      home.chatInboxStatus = warnings.join(' ')
    })().catch(error => {
      home.chatInboxStatus = error instanceof Error ? error.message : 'Unable to refresh your inbox.'
    }).finally(() => {
      inboxRefreshInFlight = false
      home.loadingInbox = false
      logPerformance('inbox refresh', startedAt)
      if (inboxRefreshQueued) {
        inboxRefreshQueued = false
        refreshInbox()
      }
    })
  }
  const notifyChat = (title: string, conversationId: string): void => {
    refreshInbox()
    try {
      if ('Notification' in window && Notification.permission === 'granted' &&
        localStorage.getItem('questionaire-chat-notifications') === 'true') {
        const notification = new Notification(title, {
          body: 'Open Solid Learn to view your chat.', tag: conversationId
        })
        notification.onclick = () => {
          window.focus()
          home.dispatchEvent(new CustomEvent('questionaire-home-open-chat-invitation', {
            detail: { conversationId }
          }))
          notification.close()
        }
      }
    } catch (error) {
      home.chatInboxStatus = error instanceof Error ? error.message : 'Unable to show browser notification.'
    }
  }
  friendChatClient!.onIncoming = incoming => notifyChat(`New chat message from ${incoming.senderName}`, incoming.conversationId || '')
  friendChatClient!.onInvitation = conversation => notifyChat('You have been invited to a chat', conversation.id)
  void loadFriendSummaries(store, me).then(friends => {
    home.friends = friends
    home.friendCount = friends.length
    home.chatSenderNames = {
      ...home.chatSenderNames,
      ...Object.fromEntries(friends.map(friend => [friend.uri, friend.name]))
    }
    setChatFriends(friends)
  }).catch(error => {
    home.friendStatus = error instanceof Error ? error.message : 'Unable to load friends.'
  })
  void (async () => {
    if (!store.fetcher) throw new Error('Unable to refresh friends: no Solid fetcher is available.')
    await loadResource(store, me)
    const friends = await loadFriendSummaries(store, me)
    home.friends = friends
    home.friendCount = friends.length
    setChatFriends(friends)
  })().catch(error => {
    home.friendStatus = error instanceof Error ? error.message : 'Unable to refresh friends.'
  })
  home.addEventListener('questionaire-home-choose', () => {
    void openQuestionnaireDialog(me).catch((error: unknown) => {
      setStatus(error instanceof Error ? error.message : 'Unable to search your Pod.', 'error')
    })
  })

  let subjects: NamedNode[] = []
  let statuses = new Map<string, QuestionnaireIndexStatus>()
  const renderEntries = (): void => {
    home.entries = entriesFromSubjects(store, subjects, statuses)
  }

  // Study-card generation is implemented in its own standalone feature module.

  const setStatus = (text: string, kind: 'info' | 'error' = 'info'): void => {
    home.status = kind === 'error'
      ? userFacingMessage(text, 'Unable to load Questionnaire data.', 'Questionnaire home error')
      : text
    home.statusKind = kind
  }

  home.addEventListener('questionaire-home-generate-cards', () => {
    const endpoint = getAppServicesEndpoint({
      dev: import.meta.env.DEV,
      appServicesEndpoint: import.meta.env.VITE_SOLID_APP_SERVICES_ENDPOINT,
      legacySidecarEndpoint: import.meta.env.VITE_QUIZ_SIDECAR_ENDPOINT
    })
    if (!endpoint) {
      setStatus('Configure the application-services endpoint to generate study cards.', 'error')
      return
    }
    if (!workspaceUrl) {
      setStatus('Create your Questionnaires workspace before generating study cards.', 'error')
      return
    }
    renderDocumentGeneration({ app, me, endpoint, store, workspaceUrl, fileTitle, escapeHtml, renderLibrary })
  })
  home.addEventListener('questionaire-home-open-english', event => {
    const detail = (event as CustomEvent<EnglishPracticeType | EnglishPracticeAttempt | { practiceType: EnglishPracticeType, resource?: NamedNode }>).detail
    const attempt = typeof detail === 'object' && detail !== null && 'promptId' in detail && 'feedback' in detail
      ? detail as EnglishPracticeAttempt
      : undefined
    const practiceType = attempt?.practiceType ??
      (typeof detail === 'object' && detail !== null && 'practiceType' in detail
        ? detail.practiceType
        : detail === 'essay' ? 'essay' : 'paragraph')
    const resource = !attempt && typeof detail === 'object' && detail !== null && 'resource' in detail
      ? detail.resource
      : undefined
    void (async () => {
     if (resource) {
       await loadResource(store, resource)
     }
     const resourcePrompt = resource
       ? store.anyValue(sym(`${resource.uri}#this`), quizVocabulary('prompt'), undefined, resource) ?? ''
       : ''
     const promptId = attempt?.promptId ??
       (resource ? practiceType === 'paragraph' ? 'custom-paragraph' : 'custom' : '')
     await renderEnglishPractice(
       me, practiceType, promptId, attempt?.prompt ?? resourcePrompt,
       undefined, attempt, false, resource
     )
    })().catch(error => {
     message(`Unable to open English practice: ${error instanceof Error ? error.message : String(error)}`, 'error')
    })
    home.addEventListener('questionaire-home-open-english-attempts', () => {
      void renderEnglishPractice(me, 'paragraph', '', '', undefined, undefined, true).catch(error => {
        message(`Unable to open English attempts: ${error instanceof Error ? error.message : String(error)}`, 'error')
      })
    })
  })
  home.addEventListener('questionaire-home-open-sentence-workshop', () => {
    renderSentenceWorkshop()
  })
  home.addEventListener('questionaire-home-open-pod', () => {
    void openStorageFileDialog(me).catch((error: unknown) => {
      setStatus(error instanceof Error ? error.message : 'Unable to browse your Pod.', 'error')
    })
  })
  home.addEventListener('questionaire-home-print-content', event => {
    const detail = (event as CustomEvent<{ title?: string, content?: string }>).detail
    if (!detail?.title || detail.content === undefined) {
      message('Unable to prepare this resource for printing.', 'error')
      return
    }
    printContent(detail.title, detail.content)
  })
  home.addEventListener('questionaire-home-print-resource', event => {
    const detail = (event as CustomEvent<{ resource?: NamedNode, title?: string, kind?: 'quiz' | 'document' }>).detail
    if (!detail?.resource || !detail.title) {
      message('Unable to prepare this resource for printing.', 'error')
      return
    }
    try {
      printResource(store, detail.resource, detail.title, detail.kind)
    } catch (error) {
      message(error instanceof Error ? error.message : 'Unable to print this resource.', 'error')
    }
  })
  const openFriendChat = (conversationId = ''): void => {
    if (!friendChatClient) return
    if (friendChatDialog?.isConnected) {
      if (conversationId) void friendChatDialog.openConversation(conversationId)
      return
    }
    const dialog = document.createElement('questionaire-friend-chat-dialog') as FriendChatDialog
    dialog.client = friendChatClient
    dialog.friends = home.friends
    dialog.initialConversation = conversationId
    dialog.onNotify = async (conversation, kind) => {
      await sendChatInboxNotifications(store, me, conversation, kind)
    }
    dialog.onClose = () => {
      dialog.remove()
      friendChatDialog = undefined
    }
    friendChatDialog = dialog
    document.body.append(dialog)
  }
  home.addEventListener('questionaire-home-open-chat', () => openFriendChat())
  home.addEventListener('questionaire-home-refresh-inbox', refreshInbox)
  home.addEventListener('questionaire-home-mark-notification-read', event => {
    const uri = (event as CustomEvent<string>).detail
    if (!uri) return
    const chatNotification = home.chatInboxNotifications.find(notification => notification.uri === uri)
    void markInboxNotificationRead(store, me, sym(uri)).then(() => {
      home.chatInboxNotifications = home.chatInboxNotifications.map(notification =>
        notification.uri === sym(uri).uri ? { ...notification, read: true } : notification)
      if (chatNotification && !chatNotification.read) {
        home.chatInboxUnread = Math.max(0, home.chatInboxUnread - 1)
      }
      home.sharedEntries = home.sharedEntries.map(entry =>
        entry.notification?.uri === sym(uri).uri ? { ...entry, read: true } : entry)
      home.sharedStudyDecks = home.sharedStudyDecks.map(entry =>
        entry.notification.uri === sym(uri).uri ? { ...entry, read: true } : entry)
      home.accessRequestNotifications = home.accessRequestNotifications.map(notification =>
        notification.uri === sym(uri).uri ? { ...notification, read: true } : notification)
      home.studyTaskNotifications = home.studyTaskNotifications.map(notification =>
        notification.uri === sym(uri).uri ? { ...notification, read: true } : notification)
    }).catch(error => {
      const failure = error instanceof Error ? error.message : 'Unable to mark the inbox item as read.'
      home.chatInboxStatus = failure
      setStatus(failure, 'error')
    })
  })
  home.addEventListener('questionaire-home-dismiss-notification', event => {
    const uri = (event as CustomEvent<string>).detail
    if (!uri) return
    const chatNotification = home.chatInboxNotifications.find(notification => notification.uri === uri)
    const notification = sym(uri)
    void deleteInboxNotification(store, me, notification).then(() => {
      home.chatInboxNotifications = home.chatInboxNotifications.filter(item => item.uri !== uri)
      if (chatNotification && !chatNotification.read) {
        home.chatInboxUnread = Math.max(0, home.chatInboxUnread - 1)
      }
      home.sharedEntries = home.sharedEntries.filter(entry => entry.notification?.uri !== uri)
      home.sharedStudyDecks = home.sharedStudyDecks.filter(entry => entry.notification.uri !== uri)
      home.accessRequestNotifications = home.accessRequestNotifications.filter(item => item.uri !== uri)
      home.studyTaskNotifications = home.studyTaskNotifications.filter(item => item.uri !== uri)
      home.chatInboxStatus = 'Notification removed from your inbox.'
    }).catch(error => {
      const failure = error instanceof Error ? error.message : 'Unable to remove the inbox item.'
      home.chatInboxStatus = failure
      setStatus(failure, 'error')
    })
  })
  home.addEventListener('questionaire-home-accept-study-task', event => {
    const task = (event as CustomEvent<StudyTaskAssignment>).detail
    if (!task) return
    void (async () => {
      const tracker = await loadStudyTracker(store, me)
      await saveStudyTracker(store, me, tracker, [...tracker.tasks, {
        id: `assigned-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        date: task.date,
        text: task.title,
        completed: false,
        ...(task.subject ? { subject: task.subject } : {}),
        ...(task.resource ? { resource: task.resource } : {})
      }])
      await deleteInboxNotification(store, me, sym(task.uri))
      home.studyTaskNotifications = home.studyTaskNotifications.filter(item => item.uri !== task.uri)
      home.chatInboxStatus = 'Study task added to your planner.'
    })().catch(error => {
      const failure = error instanceof Error ? error.message : 'Unable to add the study task to your planner.'
      home.chatInboxStatus = failure
      setStatus(failure, 'error')
    })
  })
  home.addEventListener('questionaire-home-store-study-module', event => {
    const task = (event as CustomEvent<StudyTaskAssignment>).detail
    if (!task?.resource) return
    const assignedResource = task.resource
    if (!workspaceUrl) {
      const failure = 'Create your Questionnaires workspace before adding this Study Module.'
      home.chatInboxStatus = failure
      setStatus(failure, 'error')
      return
    }
    void (async () => {
      home.chatInboxStatus = `Adding ${task.title} to your Study Planner…`
      const module = await storeAssignedStudyModule(store, me, workspaceUrl, assignedResource)
      const moduleCatalogError = await recordWorkspaceCatalogChange(store, me, {
        studyModule: { resource: module.resource, title: task.title }
      }, workspaceUrl)
      if (moduleCatalogError) throw new Error(moduleCatalogError)
      const tracker = await loadStudyTracker(store, me)
      const trackerTaskId = `assigned-${task.notificationId}`
      if (!tracker.tasks.some(existing => existing.id === trackerTaskId)) {
        home.chatInboxStatus = `Adding ${task.title} to your Study Planner for ${task.date}…`
        await saveStudyTracker(store, me, tracker, [...tracker.tasks, {
          id: trackerTaskId,
          date: task.date,
          text: task.title,
          completed: false,
          ...(task.subject ? { subject: task.subject } : {}),
          resource: module.resource
        }])
      }

      const savedQuestionnaires: QuestionnaireEntry[] = []
      const failures: string[] = []
      for (const [index, step] of module.steps.entries()) {
        home.chatInboxStatus = `Adding resource ${index + 1} of ${module.steps.length} to your catalog: ${step.title}…`
        try {
          await loadResource(store, step.resource)
          let entry: QuestionnaireEntry | undefined
          try {
            entry = entriesFromSubjects(store, [step.resource], new Map())[0]
          } catch {
            entry = undefined
          }
          if (entry?.kind === 'quiz' || entry?.kind === 'survey') {
            await storeSharedQuestionnaire(store, me, workspaceUrl, {
              ...entry,
              stored: true,
              read: true,
              sharedBy: { uri: '', label: 'Study Module' }
            })
            const catalogError = await recordWorkspaceCatalogChange(store, me, { entry }, workspaceUrl)
            if (catalogError) throw new Error(catalogError)
            savedQuestionnaires.push(entry)
          } else {
            await storeSharedDocument(store, me, workspaceUrl, {
              resource: step.resource,
              title: step.title,
              folder: 'Study Module resources'
            })
            const catalogError = await recordWorkspaceCatalogChange(store, me, {
              document: { resource: step.resource, title: step.title }
            }, workspaceUrl)
            if (catalogError) throw new Error(catalogError)
          }
        } catch (error) {
          failures.push(`${step.title}: ${error instanceof Error ? error.message : 'Unable to add this resource.'}`)
        }
      }

      home.studyModules = [...home.studyModules.filter(candidate => candidate.resource.uri !== module.resource.uri), module]
      home.savedEntries = [
        ...home.savedEntries.filter(entry => !savedQuestionnaires.some(saved => saved.subject.uri === entry.subject.uri)),
        ...savedQuestionnaires
      ]
      if (failures.length) {
        throw new Error(`${task.title} was added to your Study Planner, but ${failures.length} resource${failures.length === 1 ? '' : 's'} could not be added to your catalog: ${failures.join(' ')}`)
      }
      await deleteInboxNotification(store, me, sym(task.uri))
      home.studyTaskNotifications = home.studyTaskNotifications.filter(item => item.uri !== task.uri)
      home.chatInboxStatus = `${task.title} was added to your Study Planner and its resources were added to your catalog.`
    })().catch(error => {
      const failure = error instanceof Error ? error.message : 'Unable to add the Study Module to your Study Planner.'
      home.chatInboxStatus = failure
      setStatus(failure, 'error')
    })
  })
  home.addEventListener('questionaire-home-open-study-task', event => {
    const task = (event as CustomEvent<StudyTaskAssignment>).detail
    const resource = task?.resource
    if (!resource) {
      home.chatInboxStatus = 'This task does not contain an activity to open.'
      return
    }
    const mathModule = mathPracticeModuleFromResource(resource)
    if (mathModule) {
      void (async () => {
        await loadResource(store, resource)
        await renderMathPractice(me, mathModule, mathPracticeQuestionCountFromResource(store, resource) ?? 10,
          mathPracticeTablesFromResource(store, resource))
      })().catch(error => {
        const failure = error instanceof Error ? error.message : 'Unable to open the assigned Math Practice activity.'
        home.chatInboxStatus = failure
        setStatus(failure, 'error')
      })
      return
    }
    const englishPractice = parseEnglishPracticeResource(resource.uri)
    if (!englishPractice) {
      home.chatInboxStatus = 'This task does not contain an English practice activity.'
      return
    }
    void renderEnglishPractice(me, englishPractice.practiceType, englishPractice.promptId, task.title).catch(error => {
      const failure = error instanceof Error ? error.message : 'Unable to open the assigned English activity.'
      home.chatInboxStatus = failure
      setStatus(failure, 'error')
    })
  })
  home.addEventListener('questionaire-home-copy-webid', event => {
    const webId = (event as CustomEvent<string>).detail
    if (!webId) return
    copiedRequesterWebId = webId
    const copy = navigator.clipboard?.writeText
      ? navigator.clipboard.writeText(webId)
      : Promise.reject(new Error('Clipboard access is unavailable in this browser.'))
    void copy.catch(() => {
      const input = document.createElement('textarea')
      input.value = webId
      input.setAttribute('readonly', '')
      input.style.position = 'fixed'
      input.style.opacity = '0'
      document.body.append(input)
      input.select()
      const copied = document.execCommand('copy')
      input.remove()
      if (!copied) throw new Error('Unable to copy the requester WebID.')
    }).then(() => {
      home.chatInboxStatus = 'Requester WebID copied. It will be ready in Manage Access.'
      home.status = home.chatInboxStatus
      home.statusKind = 'info'
    }).catch(error => {
      home.chatInboxStatus = error instanceof Error ? error.message : 'Unable to copy the requester WebID.'
      home.status = home.chatInboxStatus
      home.statusKind = 'error'
    })
  })
  home.addEventListener('questionaire-home-open-chat-invitation', event => {
    const notification = (event as CustomEvent<{ conversationId?: string }>).detail
    openFriendChat(notification?.conversationId)
  })
  home.addEventListener('questionaire-home-open-study-deck', event => {
    const uri = (event as CustomEvent<string>).detail
    void renderStudyDeck(me, uri, { app, escapeHtml, workspaceUrl, getQuizGameEndpoint, renderLibrary }).catch(error => {
      setStatus(error instanceof Error ? error.message : 'Unable to open study cards.', 'error')
    })
  })
  home.addEventListener('questionaire-home-share-study-deck', event => {
    const uri = (event as CustomEvent<string>).detail
    if (!uri) return
    try {
      if (solidLogicSingleton.store !== store) {
        throw new Error('This host does not expose its access-control service to study cards.')
      }
      const deck = home.studyDecks.find(candidate => candidate.uri === uri)
      showDialog<QuestionnaireAccessControlModal>(QuestionnaireAccessControlModal, {
        props: { resources: [{ uri, type: 'study-deck', label: deck?.title }], store }
      })
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to open study-card sharing.', 'error')
    }
  })
  home.addEventListener('questionaire-home-share-quiz', event => {
    const uri = (event as CustomEvent<string>).detail
    if (!uri) return
    try {
      if (!home.publishedAccessReady) {
        throw new Error('Published quizzes are still being checked. Please try again shortly.')
      }
      const quiz = home.publishedEntries.find(candidate => candidate.subject.uri === uri)
      if (!quiz) throw new Error('This published quiz could not be verified. Refresh the page and try again.')
      showDialog<QuestionnaireAccessControlModal>(QuestionnaireAccessControlModal, {
        props: {
          resources: [{
            uri: questionnaireAccessContainerUri(uri),
            notificationUri: uri,
            type: 'questionnaire',
            label: quiz?.title
          }],
          initialPrincipal: copiedRequesterWebId,
          store
        }
      })
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to open quiz sharing.', 'error')
    }
  })
  home.addEventListener('questionaire-home-assign-document', event => {
    const document = (event as CustomEvent<WorkspaceDocument>).detail
    if (!document?.resource?.value) return
    const entry = {
      subject: document.resource,
      title: document.title,
      description: '',
      kind: 'survey' as const,
      questionCount: 0,
      indexes: { public: false, private: false }
    }
    showDialog<StudyPlannerAddDialog>(StudyPlannerAddDialog, {
      props: {
        entry,
        activityResource: document.resource,
        activityTitle: document.title,
        activityLabel: 'document',
        store,
        user: me
      }
    })
  })
  home.addEventListener('questionaire-home-share-document', event => {
    const document = (event as CustomEvent<WorkspaceDocument>).detail
    if (!document?.resource?.value) return
    showDialog<QuestionnaireAccessControlModal>(QuestionnaireAccessControlModal, {
      props: {
        resources: [{ uri: document.resource.value, type: 'document', label: document.title }],
        store
      }
    })
  })
  home.addEventListener('questionaire-home-store-document', event => {
    const document = (event as CustomEvent<WorkspaceDocument>).detail
    if (!document?.resource?.value || !workspaceUrl) return
    void storeSharedDocument(store, me, workspaceUrl, document).then(() => {
      return recordWorkspaceCatalogChange(store, me, {
        document: { resource: document.resource, title: document.title }
      }, workspaceUrl)
    }).then(catalogError => {
      if (catalogError) throw new Error(catalogError)
      home.documents = [
        ...home.documents.filter(candidate => candidate.resource.value !== document.resource.value),
        { ...document, stored: true, notification: undefined }
      ]
      home.status = `${document.title} was added to My Documents.`
      home.statusKind = 'info'
    }).catch(error => {
      home.status = userFacingError(error, 'Unable to add the shared document.', 'Unable to add the shared document.')
      home.statusKind = 'error'
    })
  })
  home.addEventListener('questionaire-home-manage-access', () => {
    if (!home.publishedAccessReady) {
      setStatus('Published quizzes are still being checked. Please try again shortly.', 'info')
      return
    }
    const accessEntries = home.publishedEntries
    showDialog<QuestionnaireAccessSelectionDialog>(QuestionnaireAccessSelectionDialog, {
      props: {
        publishedEntries: accessEntries,
        studyDecks: home.studyDecks,
        onManageAccess: ({ subjects, studyDeckUris }) => {
          queueMicrotask(() => showDialog<QuestionnaireAccessControlModal>(QuestionnaireAccessControlModal, {
            props: {
              resources: [
                ...subjects.map(subject => ({
                  uri: questionnaireAccessContainerUri(subject.uri),
                  notificationUri: subject.uri,
                  type: 'questionnaire' as const,
                  label: accessEntries.find(entry => entry.subject.uri === subject.uri)?.title
                })),
                ...studyDeckUris.map(uri => ({
                  uri,
                  type: 'study-deck' as const,
                  label: home.studyDecks.find(deck => deck.uri === uri)?.title
                }))
              ],
              initialPrincipal: copiedRequesterWebId,
              store
            }
          }))
        }
      }
    })
  })
  home.addEventListener('questionaire-home-store-study-deck', event => {
    const entry = (event as CustomEvent<SharedStudyDeckEntry>).detail
    if (!entry) return
    void (async () => {
      if (!workspaceUrl) {
        workspaceUrl = await ensureQuestionnaireWorkspaceWithConsent(me) ?? ''
      }
      if (!workspaceUrl) {
        home.status = 'Create your Questionnaires workspace before saving shared study cards.'
        home.statusKind = 'info'
        return
      }
      home.workspaceReady = true
      await storeSharedStudyDeck(store, me, workspaceUrl, entry)
      const catalogError = await recordWorkspaceCatalogChange(store, me, {
        studyDeck: { resource: sym(entry.uri), title: entry.title }
      }, workspaceUrl)
      if (catalogError) throw new Error(catalogError)
      await deleteInboxNotification(store, me, entry.notification)
      home.sharedStudyDecks = home.sharedStudyDecks.map(deck =>
        deck.uri === entry.uri ? { ...deck, stored: true } : deck)
      if (workspaceUrl) {
        home.studyDecks = await loadStudyDecks(workspaceUrl, me)
        writeHomeMetadataCache(me, home.publishedEntries, home.studyDecks)
      }
      refreshInbox()
      home.status = `${entry.title} is now in your study-card library.`
      home.statusKind = 'info'
    })().catch(error => {
      setStatus(error instanceof Error ? error.message : 'Unable to store shared study cards.', 'error')
    })
  })
  home.addEventListener('questionaire-home-resume-pokemon-choice', () => {
    void (async () => {
      const progress = home.pokemonProgress ?? await loadPokemonProgress(store, me)
      if (!progress?.pendingChoices.length) return
      const resumed = await resumeDeferredPokemonChoices(store, me)
      home.pokemonProgress = resumed
      await showPokemonLevelUp(store, me, resumed, updated => {
        home.pokemonProgress = updated
      })
    })().catch(error => {
      setStatus(error instanceof Error ? error.message : 'Unable to reopen your Pokémon choice.', 'error')
    })
  })

  void (async () => {
    if (workspaceUrl) {
      const decks = await loadStudyDecks(workspaceUrl, me, { loadProgress: false })
      home.studyDecks = decks
      writeHomeMetadataCache(me, home.publishedEntries, decks)
    }
  })().catch(error => {
    home.status = userFacingError(error, 'Unable to load saved or shared study cards.', 'Unable to load saved or shared study cards.')
    home.statusKind = 'error'
  })

  home.addEventListener('questionaire-home-create', event => {
    const format = (event as CustomEvent<{ format?: CreationFormat }>).detail?.format ?? 'quiz'
    void (async () => {
      if (!workspaceUrl) {
        workspaceUrl = await ensureQuestionnaireWorkspaceWithConsent(me) ?? ''
      }
      if (!workspaceUrl) {
        home.status = 'Create your Questionnaires workspace before creating content.'
        home.statusKind = 'info'
        return
      }
      home.workspaceReady = Boolean(workspaceUrl)
      home.workspaceUrl = workspaceUrl
      await renderContainerPicker(me, workspaceUrl, format)
    })().catch((error: unknown) => {
      message(error instanceof Error ? error.message : 'Unable to browse your Pod.', 'error')
    })
  })
  home.addEventListener('questionaire-home-create-writing-practice', (event) => {
    const practiceType = (event as CustomEvent<{ practiceType?: EnglishPracticeType }>).detail?.practiceType ?? 'paragraph'
    void (async () => {
      if (!workspaceUrl) {
        workspaceUrl = await ensureQuestionnaireWorkspaceWithConsent(me) ?? ''
      }
      if (!workspaceUrl) {
        home.status = 'Create your Questionnaires workspace before creating writing practice.'
        home.statusKind = 'info'
        return
      }
      home.workspaceReady = true
      home.workspaceUrl = workspaceUrl
      await renderContainerPicker(me, workspaceUrl, 'writing-practice', practiceType)
    })().catch((error: unknown) => {
      message(error instanceof Error ? error.message : 'Unable to browse your Pod.', 'error')
    })
  })
  home.addEventListener('questionaire-home-edit-writing-practice', (event) => {
    const detail = (event as CustomEvent<{
      practiceType?: EnglishPracticeType
      title?: string
      prompt?: string
      resource?: NamedNode
    }>).detail
    if (!detail?.title || !detail.resource ||
        (detail.practiceType !== 'paragraph' && detail.practiceType !== 'essay')) {
      message('Unable to open the selected writing question.', 'error')
      return
    }
    const { resource, practiceType } = detail
    const folderUrl = resource.uri.endsWith('/index.ttl')
      ? resource.uri.replace(/index\.ttl$/, '')
      : resource.uri.slice(0, resource.uri.lastIndexOf('/') + 1)
    void (async () => {
      await loadResource(store, resource)
      const prompt = store.anyValue(sym(`${resource.uri}#this`), quizVocabulary('prompt'), undefined, resource) ?? ''
      await renderEnglishPractice(
        me,
        practiceType,
        practiceType === 'paragraph' ? 'custom-paragraph' : 'custom',
        prompt,
        folderUrl,
        undefined,
        false,
        resource
      )
    })().catch(error => {
      message(`Unable to open writing question: ${error instanceof Error ? error.message : String(error)}`, 'error')
    })
  })
  home.addEventListener('questionaire-home-select-study-module-location', (event) => {
    const beginCreate = (event as CustomEvent<{
      beginCreate?: (folderUrl: string, title: string) => void
    }>).detail?.beginCreate
    void (async () => {
      if (!workspaceUrl) workspaceUrl = await ensureQuestionnaireWorkspaceWithConsent(me) ?? ''
      if (!workspaceUrl) {
        home.status = 'Create your Questionnaires workspace before creating a Study Module.'
        home.statusKind = 'info'
        return
      }
      if (!beginCreate) throw new Error('Study Module builder is unavailable.')
      await renderStudyModuleContainerPicker(me, workspaceUrl, async (baseUrl, name) => {
        beginCreate(baseUrl, name)
      })
    })().catch(error => {
      home.status = userFacingError(error, 'Unable to choose the Study Module location.', 'Unable to choose the Study Module location.')
      home.statusKind = 'error'
    })
  })
  home.addEventListener('questionaire-home-create-study-module', event => {
    const detail = (event as CustomEvent<SaveStudyModuleRequest>).detail
    const save = async () => {
      if (!detail?.title || !detail.folderUrl || !detail.steps?.length) {
        throw new Error('A Study Module needs a location, title, and at least one step.')
      }
      const steps = detail.steps.map(step => ({ ...step, resource: sym(step.resource) }))
      const existing = detail.resourceUri
        ? home.studyModules.find(module => module.resource.uri === detail.resourceUri)
        : undefined
      if (detail.resourceUri && !existing) throw new Error('The Study Module being edited is no longer in the library.')
      const saved = existing
        ? await updateStudyModule(store, me, existing, detail.title, detail.description, detail.requireOrder, steps, detail.learningGoal, detail.estimatedMinutes)
        : await createStudyModule(
          store,
          me,
          `${detail.folderUrl.replace(/\/?$/, '/')}${encodeURIComponent(detail.title)}/`,
          detail.title,
          detail.description,
          detail.requireOrder,
          steps,
          detail.learningGoal,
          detail.estimatedMinutes
        )
      home.studyModules = [saved, ...home.studyModules.filter(module => module.resource.uri !== saved.resource.uri)]
        const catalogError = await recordWorkspaceCatalogChange(store, me, {
          studyModule: { resource: saved.resource, title: saved.title }
        }, workspaceUrl)
        home.status = catalogError ?? 'Study Module draft saved.'
        home.statusKind = catalogError ? 'error' : 'info'
      detail.onSaved(saved)
    }
    save().catch(error => {
      detail?.onError(error)
      home.status = userFacingError(error, 'Unable to save the Study Module.', 'Unable to save the Study Module.')
      home.statusKind = 'error'
    })
  })
  home.addEventListener('questionaire-home-publish-study-module', event => {
    const { module, onComplete } = (event as CustomEvent<PublishStudyModuleRequest>).detail
    publishStudyModule(store, me, module).then(published => {
      home.studyModules = home.studyModules.map(candidate =>
        candidate.resource.uri === module.resource.uri ? published : candidate)
      home.status = 'Study Module published. Future edits require publishing a new snapshot.'
      home.statusKind = 'info'
      onComplete()
    }).catch(error => {
      onComplete(error)
      home.status = userFacingError(error, 'Unable to publish the Study Module.', 'Unable to publish the Study Module.')
      home.statusKind = 'error'
    })
  })
  home.addEventListener('questionaire-home-add-study-module-to-tracker', event => {
    const { module, onOpened } = (event as CustomEvent<AssignStudyModuleRequest>).detail
    try {
      if (!module.publishedResource) throw new Error('Publish the Study Module before assigning it.')
      showDialog<StudyPlannerAddDialog>(StudyPlannerAddDialog, {
        props: {
          activityTitle: module.title,
          activityResource: module.publishedResource,
          activityResources: module.steps.map(step => step.resource),
          activityLabel: 'study module',
          store,
          user: me,
          onSaved: () => home.dispatchEvent(new CustomEvent('questionaire-home-tracker-updated'))
        }
      })
      onOpened()
    } catch (error) {
      onOpened()
      home.status = userFacingError(error, 'Unable to assign the Study Module.', 'Unable to assign the Study Module.')
      home.statusKind = 'error'
    }
  })
  home.addEventListener('questionaire-home-share-study-module', event => {
    const module = (event as CustomEvent<StudyModuleEntry>).detail
    if (!module.publishedResource) {
      home.status = 'Publish the Study Module before managing access.'
      home.statusKind = 'error'
      return
    }
    showDialog<QuestionnaireAccessControlModal>(QuestionnaireAccessControlModal, {
      props: { resources: [{ uri: module.publishedResource.uri, type: 'document', label: module.title }], store }
    })
  })
  home.addEventListener('questionaire-home-study-module-progress-error', event => {
    const error = (event as CustomEvent<unknown>).detail
    home.status = userFacingError(error, 'Unable to save Study Module progress.', 'Unable to save Study Module progress.')
    home.statusKind = 'error'
  })
  home.addEventListener('questionaire-home-study-module-progress-updated', event => {
    const progress = (event as CustomEvent<import('../service/studyModuleProgress').StudyModuleProgress>).detail
    if (progress?.moduleUri) home.studyModuleProgress = {
      ...home.studyModuleProgress,
      [progress.moduleUri]: progress
    }
  })
  home.addEventListener('questionaire-home-open-study-module-step', (event) => {
    const detail = (event as CustomEvent<OpenStudyModuleStep>).detail
    void openStudyModuleResource(me, detail).catch(error => {
      home.status = userFacingError(error, 'Unable to open the Study Module step.', 'Unable to open the Study Module step.')
      home.statusKind = 'error'
    })
  })
  home.addEventListener('questionaire-home-open', (event) => {
    const detail = (event as CustomEvent<NamedNode | { resource?: NamedNode, label?: string, retake?: boolean }>).detail
    const subject: NamedNode | undefined = detail && 'resource' in detail
      ? detail.resource
      : detail as NamedNode | undefined
    if (subject?.uri) {
      const englishPractice = parseEnglishPracticeResource(subject.uri)
      if (englishPractice) {
        const promptText = detail && 'resource' in detail ? detail.label ?? '' : ''
        void renderEnglishPractice(me, englishPractice.practiceType, englishPractice.promptId, promptText, undefined, undefined,
          false, subject, detail && 'resource' in detail ? detail.retake === true : false).catch(error => {
          message(error instanceof Error ? error.message : 'Unable to open English practice.', 'error')
        })
        return
      }
      const open = home.section === 'shared' ? openSharedSubject : openSubject
      void open(subject.uri).catch(error => message(error instanceof Error ? error.message : 'Unable to open questionnaire.', 'error'))
    }
  })
  home.addEventListener('questionaire-home-open-profile', () => {
    window.open(me.uri, '_blank', 'noopener,noreferrer')
  })
  home.addEventListener('questionaire-home-create-workspace', () => {
    home.status = 'Creating your Questionaire workspace…'
    home.statusKind = 'info'
    void ensureQuestionnaireWorkspace(store, me).then(createdUrl => {
      workspaceUrl = createdUrl
      home.workspaceReady = true
      home.workspaceUrl = workspaceUrl
      home.workspaceCreated = true
      home.status = ''
      window.setTimeout(() => { home.workspaceCreated = false }, 4_000)
    }).catch(error => {
      home.status = userFacingError(error, 'Unable to create your Questionaire workspace.', 'Unable to create your Questionaire workspace.')
      home.statusKind = 'error'
    })
  })
  home.addEventListener('questionaire-home-play-together', (event) => {
    const entry = (event as CustomEvent<{ subject: NamedNode, title: string, questionCount: number }>).detail
    if (!entry?.subject || !home.liveGameEndpoint) return
    renderLiveQuiz(entry, home.liveGameEndpoint, getQuizAppServicesEndpoint())
  })
  home.addEventListener('questionaire-home-add-friend', event => {
    const uri = (event as CustomEvent<string>).detail
    home.friendBusy = true
    home.friendStatus = 'Saving the friend link to your profile. This may take a little while as your Pod is updated…'
    void addFriend(store, me, uri).then(async () => {
      home.friends = await loadFriendSummaries(store, me)
      home.friendCount = home.friends.length
      setChatFriends(home.friends)
      home.friendStatus = 'Friend added to your profile.'
    }).catch(error => {
      home.friendStatus = error instanceof Error ? error.message : 'Unable to add this friend. Check that your profile is writable.'
    }).finally(() => {
      home.friendBusy = false
    })
  })
  home.addEventListener('questionaire-home-remove-friend', event => {
     const uri = (event as CustomEvent<string>).detail
     const friend = home.friends.find(candidate => candidate.uri === uri)
     home.friendStatus = `Removing ${friend?.name ?? 'friend'}…`
     void removeFriend(store, me, uri).then(async () => {
       home.friends = await loadFriendSummaries(store, me)
       home.friendCount = home.friends.length
       setChatFriends(home.friends)
       home.friendStatus = 'Friend removed from your profile.'
     }).catch(error => {
       home.friendStatus = error instanceof Error ? error.message : 'Unable to remove this friend.'
     })
  })
  home.addEventListener('questionaire-home-scroll-top', () => {
    home.shadowRoot?.querySelector('.questionaire-home-content')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
  home.addEventListener('questionaire-home-scroll-files', () => {
    home.shadowRoot?.querySelector('.questionaire-home-files')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
  home.addEventListener('questionaire-home-store', (event) => {
    const entry = (event as CustomEvent<SharedQuestionnaireEntry>).detail
    if (!entry?.subject || !workspaceUrl) return
    void storeSharedQuestionnaire(store, me, workspaceUrl, entry).then(async () => {
      const catalogError = await recordWorkspaceCatalogChange(store, me, { entry }, workspaceUrl)
      if (catalogError) throw new Error(catalogError)
      if (entry.notification) {
        await deleteInboxNotification(store, me, entry.notification)
      }
      home.sharedEntries = home.sharedEntries.map(candidate =>
        candidate.subject.uri === entry.subject.uri ? { ...candidate, stored: true } : candidate
      )
      if (!home.savedEntries.some(candidate => candidate.subject.uri === entry.subject.uri)) {
        home.savedEntries = [...home.savedEntries, entry]
      }
      refreshInbox()
    }).catch(error => {
      message(error instanceof Error ? error.message : 'Unable to store this questionnaire.', 'error')
    })
  })
  home.addEventListener('questionaire-home-store-all-shared', () => {
    if (!workspaceUrl) {
      home.addingShared = false
      home.status = 'Your Questionnaires workspace is not ready yet.'
      home.statusKind = 'error'
      return
    }

    const quizzes = home.sharedEntries.filter(entry =>
      entry.notification && !entry.stored && !entry.unavailableReason
    )
    const decks = home.sharedStudyDecks.filter(deck => !deck.stored && !deck.unavailableReason)
    if (!quizzes.length && !decks.length) {
      home.addingShared = false
      return
    }

    home.addingShared = true
    home.status = `Adding ${quizzes.length + decks.length} shared item${quizzes.length + decks.length === 1 ? '' : 's'}…`
    home.statusKind = 'info'
    void (async () => {
      const failures: string[] = []
      const storedQuizUris = new Set<string>()
      const storedDeckUris = new Set<string>()

      for (const entry of quizzes) {
        try {
          await storeSharedQuestionnaire(store, me, workspaceUrl, entry)
          const catalogError = await recordWorkspaceCatalogChange(store, me, { entry }, workspaceUrl)
          if (catalogError) throw new Error(catalogError)
          if (entry.notification) await deleteInboxNotification(store, me, entry.notification)
          storedQuizUris.add(entry.subject.uri)
        } catch (error) {
          failures.push(`${entry.title}: ${error instanceof Error ? error.message : 'Unable to add this quiz.'}`)
        }
      }

      for (const deck of decks) {
        try {
          await storeSharedStudyDeck(store, me, workspaceUrl, deck)
          const catalogError = await recordWorkspaceCatalogChange(store, me, {
            studyDeck: { resource: sym(deck.uri), title: deck.title }
          }, workspaceUrl)
          if (catalogError) throw new Error(catalogError)
          await deleteInboxNotification(store, me, deck.notification)
          storedDeckUris.add(deck.uri)
        } catch (error) {
          failures.push(`${deck.title}: ${error instanceof Error ? error.message : 'Unable to add these study cards.'}`)
        }
      }

      home.sharedEntries = home.sharedEntries.map(entry =>
        storedQuizUris.has(entry.subject.uri) ? { ...entry, stored: true } : entry
      )
      home.sharedStudyDecks = home.sharedStudyDecks.map(deck =>
        storedDeckUris.has(deck.uri) ? { ...deck, stored: true } : deck
      )
      if (storedQuizUris.size) {
        const added = quizzes.filter(entry => storedQuizUris.has(entry.subject.uri))
        const existing = new Set(home.savedEntries.map(entry => entry.subject.uri))
        home.savedEntries = [...home.savedEntries, ...added.filter(entry => !existing.has(entry.subject.uri))]
      }
      if (storedDeckUris.size) {
        if (workspaceUrl) {
          home.studyDecks = await loadStudyDecks(workspaceUrl, me)
          writeHomeMetadataCache(me, home.publishedEntries, home.studyDecks)
        }
      }
      refreshInbox()
      if (failures.length) {
        home.status = `Some shared items could not be added: ${failures.join(' ')}`
        home.statusKind = 'error'
      } else {
        home.status = `Added ${storedQuizUris.size + storedDeckUris.size} shared item${storedQuizUris.size + storedDeckUris.size === 1 ? '' : 's'} to your library.`
        home.statusKind = 'info'
      }
    })().catch(error => {
      home.status = userFacingError(error, 'Unable to add shared items.', 'Unable to add shared items.')
      home.statusKind = 'error'
    }).finally(() => {
      home.addingShared = false
    })
  })
  home.addEventListener('questionaire-home-add-index', (event) => {
    const detail = (event as CustomEvent<{ subject: NamedNode, kind: keyof QuestionnaireIndexStatus }>).detail
    if (!detail?.subject) return
    void addToTypeIndex(store, me, detail.subject, detail.kind).then(() => {
      const current = statuses.get(detail.subject.uri) ?? { public: false, private: false }
      current[detail.kind] = true
      statuses.set(detail.subject.uri, current)
      renderEntries()
    }).catch((error: unknown) => {
      setStatus(error instanceof Error ? error.message : `Unable to update the ${detail.kind} type index.`, 'error')
    })
  })
  home.addEventListener('questionaire-home-search', () => {
    setStatus('Searching your Pod for questionnaires…')
    const roots = (store.each(me, pim('storage')) as NamedNode[])
      .filter(term => term.termType === 'NamedNode')
      .map(term => term.uri)
    void crawlQuestionnaireContainers(roots, async url => {
      const container = sym(url)
      await store.fetcher!.load(container.doc())
      const children = (store.each(container, ldp('contains')) as NamedNode[])
        .filter(term => term.termType === 'NamedNode' && term.uri.endsWith('/'))
        .map(term => term.uri)
      const subject = sym(`${url}index.ttl#this`)
      try {
        await store.fetcher!.load(subject.doc())
        return { children, questionnaire: store.holds(subject, ns.rdf('type'), questionnaireClass, subject.doc()) ? subject : undefined }
      } catch {
        return { children }
      }
    }, subject => {
      if (!subjects.some(existing => existing.uri === subject.uri)) {
        subjects.push(subject)
        renderEntries()
      }
    }).then(result => {
      setStatus(result.warnings.length
        ? `Search checked ${result.scanned} containers with partial results. ${result.warnings.slice(0, 3).join(' ')}`
        : `Search checked ${result.scanned} containers.`, result.warnings.length ? 'error' : 'info')
    }).catch((error: unknown) => {
      setStatus(error instanceof Error ? error.message : 'Unable to search your Pod.', 'error')
    })
  })
  setStatus('Preparing your Questionnaires workspace…')
  let workspaceCatalog: Awaited<ReturnType<typeof readWorkspaceCatalog>> | undefined
  try {
    const foundWorkspace = await findQuestionnaireWorkspace(store, me)
    workspaceUrl ||= foundWorkspace ?? ''
    if (!workspaceUrl) {
      workspaceUrl = await ensureQuestionnaireWorkspaceWithConsent(me) ?? ''
    }
    home.workspaceReady = Boolean(workspaceUrl)
    home.workspaceUrl = workspaceUrl
  } catch (error) {
    if (!workspaceUrl) {
      home.workspaceReady = false
      setStatus(error instanceof Error ? error.message : 'Unable to prepare your Questionnaires workspace.', 'error')
    }
  }
  if (workspaceUrl) {
    home.loadingStudyModules = true
    home.loadingWritingPractice = true
    home.loadingDocuments = true
    void Promise.all([
      loadWritingPracticeResources(store, me, workspaceUrl),
      loadEnglishPracticeAttempts(store, me, workspaceUrl)
    ]).then(async ([entries, attempts]) => {
      home.writingPracticeEntries = entries
      home.writingPracticeAttempts = attempts
    }).catch(error => {
      home.status = userFacingError(error, 'Unable to load Writing Practice resources.', 'Unable to load Writing Practice resources.')
      home.statusKind = 'error'
    }).finally(() => {
      home.loadingWritingPractice = false
    })
    const catalogStartedAt = performance.now()
    try {
      const catalog = await readWorkspaceCatalog(store, me, workspaceUrl)
      if (catalog.lists) {
        home.entries = catalog.lists.entries
        home.publishedEntries = catalog.lists.publishedEntries
        home.writingPracticeEntries = catalog.lists.writingPractice
        home.documents = (catalog.lists.documents ?? []).map(({ resource, title }) => ({
          resource, title, folder: 'Catalog'
        }))
      }
      home.loadingDocuments = false
      workspaceCatalog = catalog
      home.loadingWritingPractice = false
    } catch (error) {
      home.loadingDocuments = false
      setStatus(`Unable to read the workspace catalog: ${error instanceof Error ? error.message : String(error)}`, 'error')
    } finally {
      logPerformance('workspace catalog', catalogStartedAt)
    }
    const studyModuleWorkspace = workspaceUrl
    const cataloguedModules = workspaceCatalog?.lists?.studyModules ?? []
    const mergeStudyModules = (modules: StudyModuleEntry[]) => {
      home.studyModules = deduplicateStudyModules([...home.studyModules, ...modules])
    }
    void (async () => {
      const catalogDocuments = new Map(cataloguedModules.map(({ resource }) => [resource.doc().uri, resource.doc()]))
      const catalogLoads = await Promise.allSettled([...catalogDocuments.values()].map(async resource => {
        const module = await loadStudyModule(store, me, resource)
        if (module) {
          mergeStudyModules([module])
          home.loadingStudyModules = false
        }
      }))

      const modules = await loadStudyModules(store, me, studyModuleWorkspace, new Set(catalogDocuments.keys()))
      mergeStudyModules(modules)
      home.loadingStudyModules = false
      const failed = catalogLoads.find(result => result.status === 'rejected')
      if (failed?.status === 'rejected') throw failed.reason
    })().catch(error => {
      home.status = userFacingError(error, 'Unable to load all Study Modules.', 'Unable to load all Study Modules.')
      home.statusKind = 'error'
    }).finally(() => {
      home.loadingStudyModules = false
    })
    void (async () => {
      if (workspaceUrl) {
        const decks = await loadStudyDecks(workspaceUrl, me)
        home.studyDecks = decks
        writeHomeMetadataCache(me, home.publishedEntries, decks)
      }
    })().catch(error => {
      home.status = userFacingError(error, 'Unable to refresh shared study cards.', 'Unable to refresh shared study cards.')
      home.statusKind = 'error'
    })
  }
  let fastPublishedPromise: Promise<QuestionnaireEntry[]> | undefined
  let fastPublishedSubjectUris = new Set<string>()
  const publishedDocuments = new Map<string, Promise<void>>()
  const reportUnavailablePublishedVersions = () => {
    setStatus('Some published quiz versions could not be verified or ordered, so their latest versions are not shown. Check their access and try again.', 'error')
  }
  try {
    statuses = await loadTypeIndexes(store, me)
    subjects = [...statuses.keys()].map(uri => sym(uri))
    fastPublishedSubjectUris = new Set(subjects.map(subject => subject.uri))
    const indexedPublishedStartedAt = performance.now()
    fastPublishedPromise = ownPublishedQuestionnaires(store, subjects, reportUnavailablePublishedVersions, publishedDocuments)
    void fastPublishedPromise.then(entries => {
      logPerformance('indexed published quizzes', indexedPublishedStartedAt)
      if (!workspaceCatalog?.lists) {
        home.publishedEntries = entries
        writeHomeMetadataCache(me, entries, home.studyDecks)
        renderEntries()
      }
    })
    if (!workspaceCatalog?.lists) renderEntries()
  } catch (error) {
    setStatus(`Could not load all type indexes: ${error instanceof Error ? error.message : 'unknown error'}`, 'error')
  }
  if (workspaceUrl) {
    const workspaceScanStartedAt = performance.now()
    try {
      const workspaceSubjects = await questionnairesInWorkspace(store, workspaceUrl)
      subjects = [...new Map([...subjects, ...workspaceSubjects].map(subject => [subject.uri, subject])).values()]
      if (home.statusKind !== 'error') setStatus('')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to load your Questionnaires workspace.', 'error')
    } finally {
      logPerformance('workspace scan', workspaceScanStartedAt)
    }
  }
  const publishedStartedAt = performance.now()
  const discoveredUris = new Set(subjects.map(subject => subject.uri))
  const catalogOnlySubjects = workspaceCatalog?.lists?.entries
    .filter(entry => !discoveredUris.has(entry.subject.uri))
    .map(entry => entry.subject) ?? []
  subjects.push(...catalogOnlySubjects)
  const hasWorkspaceOnlySubjects = subjects.some(subject => !fastPublishedSubjectUris.has(subject.uri))
  const fastPublishedEntries = await fastPublishedPromise
  home.publishedEntries = hasWorkspaceOnlySubjects || !fastPublishedEntries
    ? await ownPublishedQuestionnaires(store, subjects, reportUnavailablePublishedVersions, publishedDocuments)
    : fastPublishedEntries
  const unavailable = new Set((await Promise.all(catalogOnlySubjects.map(async subject => {
    try {
      await publishedDocuments.get(subject.doc().uri)
      return null
    } catch {
      // Version verification already reported the failed read.
      return subject.uri
    }
  }))).filter(uri => uri !== null))
  subjects = subjects.filter(subject => !unavailable.has(subject.uri))
  renderEntries()
  home.publishedAccessReady = true
  home.loadingCreatedQuizzes = false
  writeHomeMetadataCache(me, home.publishedEntries, home.studyDecks)
  logPerformance('published quizzes loaded', publishedStartedAt)
  const metricsStartedAt = performance.now()
  const metricsLoaded = Promise.all(home.entries.map(async entry => {
    try {
      const metrics = await loadQuestionnaireMetrics(store, entry.subject)
      const current = home.entries.find(candidate => candidate.subject.uri === entry.subject.uri)
      if (current) {
        current.questionCount = metrics.questionCount
        home.entries = [...home.entries]
      }
    } catch {
      // Keep the initially discovered entry visible when metric documents are unavailable.
    }
  })).then(() => logPerformance('questionnaire counts loaded', metricsStartedAt))
  void metricsLoaded
  let storedUris = new Set<string>()
  if (workspaceUrl) {
    try {
      storedUris = await loadStoredQuestionnaireUris(store, workspaceUrl)
      const savedSubjects = [...storedUris].map(uri => sym(uri))
      const savedResults = await Promise.all(savedSubjects.map(async subject => {
        try {
          if (!store.fetcher) throw new Error('No Pod fetcher is available.')
          await loadResource(store, subject)
          return { subject }
        } catch (error) {
          return { error: `${subject.uri}: ${error instanceof Error ? error.message : 'Unable to load saved questionnaire.'}` }
        }
      }))
      const loadedSubjects = savedResults.flatMap(result => 'subject' in result && result.subject ? [result.subject] : [])
      home.savedEntries = entriesFromSubjects(store, loadedSubjects, new Map())
      const failedLoads = savedResults.filter(result => 'error' in result)
      if (failedLoads.length) {
        setStatus(`${failedLoads.length} saved questionnaire${failedLoads.length === 1 ? '' : 's'} could not be loaded: ${failedLoads.map(result => 'error' in result ? result.error : '').join('; ')}`, 'error')
      }
    } catch (error) {
      setStatus(`Unable to load saved questionnaires: ${error instanceof Error ? error.message : 'unknown error'}`, 'error')
    }
  }
  refreshInbox()
  void (async () => {
    try {
      const people = await solidLogicSingleton.directory.search({
        user: me,
        sources: ['contacts', 'friends'],
        maxFoafDistance: 1
      })
      const publicEntries = await discoverSharedQuestionnaires(store, people)
      const merged = new Map(home.sharedEntries.map(entry => [entry.subject.uri, entry]))
      publicEntries.forEach(entry => {
        const existing = merged.get(entry.subject.uri)
        merged.set(entry.subject.uri, existing
          ? {
              ...entry,
              stored: existing.stored,
              notification: existing.notification,
              notificationId: existing.notificationId,
              read: existing.read,
              unavailableReason: existing.unavailableReason
            }
          : entry)
      })
      home.sharedEntries = [...merged.values()]
    } catch {
      // Public discovery is optional; direct inbox shares remain visible.
    }
  })()
  void loadPokemonProgress(store, me).then(async progress => {
    home.pokemonProgress = progress
    if (progress) home.quizAverages = await quizAveragesFromProgress(store, progress.progressDocument)
    if (progress && home.isConnected && hasUndeferredPokemonChoice(progress)) {
      return showPokemonLevelUp(store, me, progress, updated => { home.pokemonProgress = updated })
    }
  }).catch(error => {
    home.status = userFacingError(error, 'Unable to load Pokémon progress.', 'Unable to load Pokémon progress.')
    home.statusKind = 'error'
  })
}

function ensurePageHeaderProvider (): void {
  const header = document.querySelector<StandalonePageHeader>('#PageHeader')
  if (!header) return
  header.loggedIn = Boolean(authn.currentUser())
}

function updatePageHeaderRegistrationLink (loggedIn = Boolean(authn.currentUser())): void {
  const header = document.querySelector<StandalonePageHeader>('#PageHeader')
  if (!header) return
  header.loggedIn = loggedIn
}

function canonicalizeLocalStandaloneUrl (): void {
  if (typeof window === 'undefined') return
  const { hostname, pathname } = window.location
  const isStandaloneHost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === 'quiz.sharontest.com'
  if (!isStandaloneHost || !pathname.endsWith('/standalone/')) return
  window.history.replaceState(null, '', `${pathname}index.html${window.location.search}${window.location.hash}`)
}

async function start (): Promise<void> {
  canonicalizeLocalStandaloneUrl()
  ensurePageHeaderProvider()
  rememberLoginReturnUrl()
  await checkUserWithoutBlockingStartup()
  updatePageHeaderRegistrationLink()
  restoreLoginReturnUrl()
  const contract = parseStandaloneUrl(window.location.href)
  if (contract.subject) {
    await openSubject(contract.subject)
    return
  }
  if (contract.baseUrl) {
    const me = authn.currentUser()
    if (!me) {
      renderWelcome()
      return
    }
    await createQuestionnaire(contract.baseUrl, me)
    return
  }
  const me = authn.currentUser()
  if (!me) {
    renderWelcome()
    return
  }
  await renderLibrary(me)
}

// Keep the requested URL intact while allowing the login flow to resume the
// create route after the identity provider redirects back to this app.
authSession.events.on('login', () => {
  ensurePageHeaderProvider()
  updatePageHeaderRegistrationLink(true)
  void start().catch((error: unknown) => {
    message(error instanceof Error ? error.message : 'Unable to load questionnaire.', 'error')
  })
})
authSession.events.on('logout', () => {
  ensurePageHeaderProvider()
  updatePageHeaderRegistrationLink(false)
  unsubscribeChatHome?.()
  unsubscribeChatHome = undefined
  friendChatClient?.disconnect()
  friendChatClient = undefined
  friendChatDialog?.remove()
  friendChatDialog = undefined
})

void start().catch((error: unknown) => {
  message(error instanceof Error ? error.message : 'Unable to load questionnaire.', 'error')
})
