import { store as solidStore } from 'solid-logic'
import { Namespace, sym, type LiveStore, type NamedNode } from 'rdflib'
import { LiveQuizClient, type LiveQuizChatMessage } from '../service/liveQuizClient'
import { loadResource } from './library'
import { loadStudyLearningProgress, recordStudyCardOutcome } from '../service/studyLearningProgress'
import { updatePokemonProgress, loadPokemonProgress } from '../service/pokemonProgress'
import { showPokemonLevelUp } from '../components/standalone/pokemon-level-up/PokemonLevelUpDialog'
import '../components/standalone/study-session-setup/StudySessionSetup'
import '../components/standalone/live-quiz/LiveStudyCards'
import '~icons/lucide/arrow-left'
import '~icons/lucide/message-circle-more'
import './standalone-study-cards.css'

const store = solidStore as LiveStore
const quizVocabulary = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')

export interface StudyCardViewContext {
  app: HTMLElement
  escapeHtml: (value: string) => string
  findStorageContainer: (me: NamedNode) => Promise<string | undefined>
  getQuizGameEndpoint: () => string
  renderLibrary: (me: NamedNode) => Promise<void>
}

export async function renderStudyDeck (
  me: NamedNode,
  uri: string,
  context: StudyCardViewContext
): Promise<void> {
  const { app, escapeHtml, findStorageContainer, getQuizGameEndpoint, renderLibrary } = context
  if (!store.fetcher) throw new Error('Unable to open study cards: no Solid fetcher is available.')
  await loadResource(store, sym(uri))
  const deck = sym(`${uri}#deck`)
  const title = store.any(deck, quizVocabulary('name'))?.value || 'Study cards'
  const cards = store.each(deck, quizVocabulary('studyCard'))
    .filter((card): card is NamedNode => card.termType === 'NamedNode')
    .map(card => ({
      uri: card.uri,
      front: store.any(card, quizVocabulary('front'))?.value ?? '',
      back: store.any(card, quizVocabulary('back'))?.value ?? ''
    }))
  const section = document.createElement('section')
  section.className = 'study-card-player'
  const chatRoomId = `study-${[...uri].reduce((hash, character) => (hash * 31 + character.charCodeAt(0)) >>> 0, 7).toString(16)}`
  const chatPanel = createStudyChatPanel(getQuizGameEndpoint(), chatRoomId)
  const back = document.createElement('button')
  back.type = 'button'
  back.className = 'study-card-player-back'
  back.innerHTML = '<icon-lucide-arrow-left aria-hidden="true"></icon-lucide-arrow-left><span>Back to decks</span>'
  back.setAttribute('aria-label', 'Back to questionnaires')
  back.addEventListener('click', () => { chatPanel.cleanup(); void renderLibrary(me) })
  const liveButton = document.createElement('button')
  liveButton.type = 'button'
  liveButton.className = 'study-card-live-button'
  liveButton.textContent = 'Play together'
  const livePanel = document.createElement('div')
  livePanel.hidden = true
  const liveStudy = document.createElement('questionaire-live-study-cards') as HTMLElement & {
    endpoint: string
    deckUri: string
    title: string
    cards: { front: string, back: string }[]
    store: typeof store
  }
  liveStudy.endpoint = getQuizGameEndpoint()
  liveStudy.deckUri = uri
  liveStudy.title = title
  liveStudy.cards = cards
  liveStudy.store = store
  liveButton.addEventListener('click', () => {
    livePanel.hidden = !livePanel.hidden
    liveButton.textContent = livePanel.hidden ? 'Play together' : 'Close live game'
  })
  livePanel.append(liveStudy)
  const content = document.createElement('div')
  const status = document.createElement('p')
  status.className = 'study-card-prompt'
  status.setAttribute('role', 'status')
  const retry = document.createElement('button')
  retry.type = 'button'
  retry.textContent = 'Retry saving progress'
  retry.hidden = true
  const setup = document.createElement('questionaire-study-session-setup') as HTMLElement & {
    cards: typeof cards
    progress?: Awaited<ReturnType<typeof loadStudyLearningProgress>>
    loading: boolean
    error: string
  }
  setup.cards = cards
  setup.loading = true
  content.append(setup)
  section.append(back, liveButton, livePanel, content, status, retry, chatPanel.element)
  app.innerHTML = ''
  app.append(section)
  let learningProgress: Awaited<ReturnType<typeof loadStudyLearningProgress>>
  try {
    const storageUrl = await findStorageContainer(me)
    if (!storageUrl) throw new Error('Your profile does not advertise a Pod for personal study progress.')
    learningProgress = await loadStudyLearningProgress(store, me, storageUrl, deck.uri)
  } catch (error) {
    setup.error = error instanceof Error ? error.message : 'Unable to load personal study progress.'
    setup.loading = false
    return
  }
  setup.progress = learningProgress
  setup.loading = false
  let sessionCards: typeof cards = []
  let current = 0
  let score = 0
  let saving = false
  let completed = false
  let saveError = ''
  let sessionId = ''
  type CardState = {
    selected?: string
    revealed: boolean
    hintVisible: boolean
    outcome?: 'correct' | 'incorrect' | 'revealed'
    saved: boolean
    awarded: boolean
    alternatives: string[]
  }
  const states = new Map<string, CardState>()
  const shuffle = <T,>(items: T[]): T[] => items
    .map(value => ({ value, sort: Math.random() }))
    .sort((left, right) => left.sort - right.sort)
    .map(item => item.value)

  const render = (): void => {
    const card = sessionCards[current]
    status.textContent = saveError || (saving ? 'Saving your progress…' : '')
    retry.hidden = !saveError || saving
    back.disabled = saving
    content.replaceChildren()
    if (!card) {
      setup.progress = learningProgress
      content.append(setup)
      return
    }
    const state = states.get(card.uri)!
    const { selected, revealed, hintVisible } = state
    const header = document.createElement('header')
    header.className = 'study-card-player-header'
    header.innerHTML = `<div><span class="study-card-kicker">STUDY SESSION</span><h1>${escapeHtml(title)}</h1></div><div class="study-card-xp"><span>XP</span><strong>${score * 2}</strong><small>+2 each</small></div>`
    if (completed) {
      const summary = document.createElement('p')
      summary.textContent = `Session complete — ${sessionCards.length} cards reviewed, ${score} correct without revealing, ${score * 2} XP earned.`
      const another = document.createElement('button')
      another.type = 'button'
      another.textContent = 'Study another set'
      another.disabled = saving || Boolean(saveError)
      another.addEventListener('click', () => { sessionCards = []; completed = false; render() })
      content.append(header, summary, another)
      return
    }
    const progress = document.createElement('div')
    progress.className = 'study-card-progress'
    progress.innerHTML = `<div class="study-card-progress-label"><span>Card ${current + 1} of ${sessionCards.length}</span><strong>${Math.round(((current + 1) / sessionCards.length) * 100)}%</strong></div><div class="study-card-progress-track"><span style="width:${((current + 1) / sessionCards.length) * 100}%"></span></div>`

    const question = document.createElement('article')
    question.className = 'study-card-question'
    question.innerHTML = `<span class="study-card-label">QUESTION</span><p>${escapeHtml(card.front)}</p>`
    const prompt = document.createElement('p')
    prompt.className = 'study-card-prompt'
    prompt.textContent = selected ? (selected === card.back ? 'Correct! Great work.' : `Not quite — the answer is “${card.back}”.`) : 'Choose the best answer'
    const choices = document.createElement('div')
    choices.className = 'study-card-choices'
    state.alternatives.forEach((alternative, index) => {
      const choice = document.createElement('button')
      choice.type = 'button'
      choice.className = 'study-card-choice'
      if (selected) choice.classList.add(alternative === card.back ? 'is-correct' : alternative === selected ? 'is-wrong' : 'is-muted')
      choice.disabled = selected !== undefined || saving || Boolean(saveError)
      choice.innerHTML = `<span>${String.fromCharCode(65 + index)}</span><strong>${escapeHtml(alternative)}</strong>${selected && alternative === card.back ? '<b>✓</b>' : ''}`
      choice.addEventListener('click', () => {
        state.selected = alternative
        if (!state.outcome) {
          state.outcome = alternative === card.back ? 'correct' : 'incorrect'
          void saveOutcome(card, state)
        } else {
          render()
        }
      })
      choices.append(choice)
    })

    const tools = document.createElement('div')
    tools.className = 'study-card-player-tools'
    const hint = document.createElement('button')
    hint.type = 'button'
    hint.className = 'study-card-tool'
    hint.textContent = hintVisible ? `Hint: ${card.back}` : '💡 Hint'
    hint.disabled = saving || Boolean(saveError)
    hint.addEventListener('click', () => {
      state.hintVisible = !hintVisible
      if (!state.outcome) { state.outcome = 'revealed'; void saveOutcome(card, state) } else render()
    })
    const reveal = document.createElement('button')
    reveal.type = 'button'
    reveal.className = 'study-card-tool'
    reveal.textContent = revealed ? `Answer: ${card.back}` : '◉ Reveal answer'
    reveal.disabled = saving || Boolean(saveError)
    reveal.addEventListener('click', () => {
      state.revealed = !revealed
      if (!state.outcome) { state.outcome = 'revealed'; void saveOutcome(card, state) } else render()
    })
    tools.append(hint, reveal)
    if (revealed && !selected) {
      const explanation = document.createElement('p')
      explanation.className = 'study-card-reveal'
      explanation.textContent = card.back
      question.append(explanation)
    }

    const navigation = document.createElement('nav')
    navigation.className = 'study-card-player-navigation'
    const previous = document.createElement('button')
    previous.type = 'button'
    previous.className = 'study-card-nav'
    previous.textContent = '← Previous'
    previous.disabled = current === 0 || saving || Boolean(saveError)
    previous.addEventListener('click', () => { current -= 1; render() })
    const next = document.createElement('button')
    next.type = 'button'
    next.className = 'study-card-nav study-card-next'
    next.textContent = current === sessionCards.length - 1 ? 'Finish session' : 'Next card →'
    next.disabled = !state.saved || saving || Boolean(saveError)
    next.addEventListener('click', () => {
      if (current < sessionCards.length - 1) {
        current += 1
        render()
      } else {
        void finishSession()
      }
    })
    navigation.append(previous, next)
    content.append(header, progress, question, prompt, choices, tools, navigation)
  }
  const saveOutcome = async (card: typeof cards[number], state: CardState): Promise<void> => {
    if (!state.outcome || saving) return
    saving = true
    saveError = ''
    render()
    try {
      if (!state.saved) {
        learningProgress = await recordStudyCardOutcome(store, learningProgress, card.uri, state.outcome)
        state.saved = true
      }
      if (state.outcome === 'correct' && !state.awarded) {
        await updatePokemonProgress(store, 2, sym(`${uri}#study-${sessionId}-${sessionCards.indexOf(card)}`), deck, me)
        state.awarded = true
        score += 1
      }
    } catch (error) {
      saveError = error instanceof Error ? error.message : 'Unable to save your study progress.'
    } finally {
      saving = false
      render()
    }
  }
  const finishSession = async (): Promise<void> => {
    completed = true
    saving = true
    saveError = ''
    render()
    try {
      const progress = await loadPokemonProgress(store, me)
      if (progress) await showPokemonLevelUp(store, me, progress)
    } catch (error) {
      saveError = error instanceof Error ? error.message : 'Unable to load your Pokémon reward.'
    } finally {
      saving = false
      render()
    }
  }
  retry.addEventListener('click', () => {
    if (completed) { void finishSession(); return }
    const card = sessionCards[current]
    const state = card && states.get(card.uri)
    if (state) void saveOutcome(card, state)
  })
  setup.addEventListener('study-session-start', event => {
    sessionCards = (event as CustomEvent<{ cards: typeof cards }>).detail.cards
    current = 0
    score = 0
    completed = false
    saveError = ''
    sessionId = crypto.randomUUID()
    states.clear()
    sessionCards.forEach(card => {
      const distractors = shuffle([...new Set(cards.filter(candidate => candidate.back !== card.back).map(candidate => candidate.back))]).slice(0, 3)
      states.set(card.uri, { revealed: false, hintVisible: false, saved: false, awarded: false, alternatives: shuffle([card.back, ...distractors]) })
    })
    render()
  })
}

export function createStudyChatPanel (endpoint: string, roomId: string): {
  element: HTMLElement
  cleanup: () => void
} {
  const element = document.createElement('section')
  element.className = 'study-card-chat'
  if (!endpoint || !roomId) return { element, cleanup: () => {} }
  const client = new LiveQuizClient({ endpoint })
  const messages: LiveQuizChatMessage[] = []
  let joined = false
  let removeMessages = () => {}
  const heading = document.createElement('div')
  heading.className = 'live-quiz-chat-heading'
  const title = document.createElement('h3')
  title.textContent = 'Study room chat'
  const count = document.createElement('span')
  const content = document.createElement('div')
  const render = (): void => {
    count.textContent = `${messages.length} message${messages.length === 1 ? '' : 's'}`
    content.innerHTML = ''
    const list = document.createElement('ol')
    list.setAttribute('aria-live', 'polite')
    messages.forEach(message => {
      const item = document.createElement('li')
      const sender = document.createElement('strong')
      sender.textContent = message.senderName
      const text = document.createElement('span')
      text.textContent = message.content
      item.append(sender, text)
      list.append(item)
    })
    content.append(list)
  }
  heading.append(title, count)
  const joinForm = document.createElement('form')
  joinForm.innerHTML = '<input name="name" required maxlength="80" autocomplete="name" placeholder="Your name"><button class="primary" type="submit">Join chat</button>'
  const status = document.createElement('p')
  status.className = 'study-card-chat-status'
  status.textContent = 'Optional — join this deck’s study room.'
  const toggle = document.createElement('button')
  toggle.className = 'study-card-chat-toggle'
  toggle.type = 'button'
  toggle.setAttribute('aria-label', 'Open study room chat')
  toggle.innerHTML = '<icon-lucide-message-circle-more aria-hidden="true"></icon-lucide-message-circle-more><span>Chat with friends</span>'
  const panel = document.createElement('div')
  panel.className = 'study-card-chat-panel live-quiz-chat'
  panel.hidden = true
  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden
  })
  joinForm.addEventListener('submit', event => {
    event.preventDefault()
    const name = new FormData(joinForm).get('name')?.toString().trim() || ''
    if (!name) return
    status.textContent = 'Connecting…'
    void client.connect().then(() => {
      joined = true
      client.joinChatRoom({ name, roomId })
      status.textContent = 'Connected to study room.'
      joinForm.remove()
      const composer = document.createElement('form')
      composer.innerHTML = '<input name="message" maxlength="500" autocomplete="off" placeholder="Say something to the room"><button class="primary" type="submit">Send</button>'
      composer.addEventListener('submit', submitEvent => {
        submitEvent.preventDefault()
        const input = composer.elements.namedItem('message') as HTMLInputElement
        client.sendChatMessage(input.value)
        input.value = ''
      })
      element.append(composer)
    }).catch(error => {
      status.textContent = error instanceof Error ? error.message : 'Unable to join study chat.'
    })
  })
  removeMessages = client.onChatMessage(message => {
    messages.push(message)
    messages.splice(0, Math.max(0, messages.length - 100))
    render()
  })
  render()
  panel.append(heading, status, joinForm, content)
  element.append(toggle, panel)
  return {
    element,
    cleanup: () => {
      if (joined) client.disconnect()
      removeMessages()
    }
  }
}
