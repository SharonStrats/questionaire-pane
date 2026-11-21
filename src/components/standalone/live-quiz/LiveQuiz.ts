import { html, nothing } from 'lit'
import { keyed } from 'lit/directives/keyed.js'
import { property } from 'lit/decorators.js'
import { state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import { sym } from 'rdflib'
import { LiveQuizClient, type LiveQuizChatMessage, type LiveQuizState } from '../../../service/liveQuizClient'
import { loadQuestionaireQuestionSummaries, type QuestionaireQuestionSummary } from '../../../service/questionQueries'
import styles from './LiveQuiz.styles.css'
import '~icons/lucide/message-circle-more'
import '../../shared/OrderingAnswer'
import '../../shared/MatchingAnswer'

export interface LiveQuizClientLike {
  connect: () => Promise<void>
  disconnect: () => void
  onState: (listener: (state: LiveQuizState) => void) => () => void
  onError: (listener: (message: string) => void) => () => void
  onGameCancelled: (listener: () => void) => () => void
  onChatMessage: (listener: (message: LiveQuizChatMessage) => void) => () => void
  sendChatMessage: (content: string) => void
  createGame: (input: { name: string, quizUri: string, questionCount: number }) => void
  joinGame: (input: { name: string, lobbyId: string }) => void
  startGame: () => void
  advanceQuestion: () => void
  submitAnswer: (questionIndex: number, score: number) => void
  finishGame: () => void
  cancelGame: () => void
  leaveGame: () => void
}

export type LiveQuizClientFactory = (endpoint: string) => LiveQuizClientLike

@customElement('questionaire-live-quiz')
export default class LiveQuiz extends WebComponent {
  static styles = styles

  @property({ type: String })
  accessor endpoint = ''

  @property({ type: String })
  accessor ticketEndpoint = ''

  @property({ type: String })
  accessor quizUri = ''

  @property({ type: String })
  accessor quizTitle = ''

  @property({ type: Number })
  accessor questionCount = 0

  @property({ attribute: false })
  accessor clientFactory: LiveQuizClientFactory = (endpoint: string) => new LiveQuizClient({
    endpoint,
    ticketEndpoint: this.ticketEndpoint || undefined
  })

  @property({ attribute: false })
  accessor store: LiveStore | undefined = undefined

  private client?: LiveQuizClientLike
  private removeStateListener?: () => void
  private removeErrorListener?: () => void
  private removeCancelledListener?: () => void
  private removeChatListener?: () => void
  private state?: LiveQuizState
  private chatMessages: LiveQuizChatMessage[] = []
  private error = ''
  private mode: 'create' | 'join' = 'create'
  private isHost = false
  private connected = false
  private submittedQuestionIndex: number | null = null
  private questionSummaries: QuestionaireQuestionSummary[] = []
  private loadedQuestionUri = ''
  private orderingAnswer: string[] = []
  private matchAnswer: string[] = []

  @state()
  private accessor chatOpen = false

  @state()
  private accessor hintVisible = false

  disconnectedCallback (): void {
    this.removeListeners()
    this.client?.disconnect()
    this.client = undefined
    super.disconnectedCallback()
  }

  private removeListeners (): void {
    this.removeStateListener?.()
    this.removeErrorListener?.()
    this.removeCancelledListener?.()
    this.removeChatListener?.()
    this.removeStateListener = undefined
    this.removeErrorListener = undefined
    this.removeCancelledListener = undefined
    this.removeChatListener = undefined
  }

  private async connect (): Promise<LiveQuizClientLike | undefined> {
    this.error = ''
    if (!this.endpoint.trim()) {
      this.error = 'Enter the realtime game endpoint.'
      this.requestUpdate()
      return undefined
    }

    this.removeListeners()
    this.client?.disconnect()
    const client = this.clientFactory(this.endpoint)
    this.client = client
    this.removeStateListener = client.onState(state => {
      if (state.currentQuestionIndex !== this.state?.currentQuestionIndex) {
        this.submittedQuestionIndex = null
        this.hintVisible = false
        this.orderingAnswer = this.questionSummaries[state.currentQuestionIndex ?? -1]?.items?.slice() ?? []
        this.matchAnswer = []
      }
      this.state = state
      if (state.quizUri && state.quizUri !== this.loadedQuestionUri) {
        void this.loadQuestions(state.quizUri)
      }
      this.requestUpdate()
    })
    this.removeErrorListener = client.onError(message => {
      this.error = message
      this.requestUpdate()
    })
    this.removeCancelledListener = client.onGameCancelled(() => {
      this.resetGame('The game was cancelled.')
    })
    this.removeChatListener = client.onChatMessage(message => {
      this.chatMessages = [...this.chatMessages, message].slice(-100)
      this.requestUpdate()
    })
    try {
      await client.connect()
      this.connected = true
      return client
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to connect to the live quiz service.'
      client.disconnect()
      this.connected = false
      this.requestUpdate()
      return undefined
    }
  }

  private async loadQuestions (quizUri: string): Promise<void> {
    if (!this.store) return
    this.loadedQuestionUri = quizUri
    try {
      this.questionSummaries = await loadQuestionaireQuestionSummaries(this.store, sym(quizUri) as NamedNode)
      if (this.state?.currentQuestionIndex !== null && this.state?.currentQuestionIndex !== undefined) {
        this.orderingAnswer = this.questionSummaries[this.state.currentQuestionIndex]?.items?.slice() ?? []
        this.matchAnswer = []
      }
      this.requestUpdate()
    } catch (error) {
      this.loadedQuestionUri = ''
      this.error = error instanceof Error ? error.message : 'Unable to load the published quiz questions.'
      this.requestUpdate()
    }
  }

  private value (form: HTMLFormElement, name: string): string {
    return new FormData(form).get(name)?.toString().trim() ?? ''
  }

  private async createGame (event: SubmitEvent): Promise<void> {
    event.preventDefault()
    const form = event.currentTarget as HTMLFormElement
    const name = this.value(form, 'name')
    const quizUri = this.value(form, 'quizUri')
    const questionCount = Number(this.value(form, 'questionCount'))
    if (!name || !quizUri || !Number.isInteger(questionCount) || questionCount < 1) {
      this.error = 'Enter your name, a quiz URI, and a question count of at least 1.'
      this.requestUpdate()
      return
    }
    const client = await this.connect()
    if (!client) return
    this.isHost = true
    void this.loadQuestions(quizUri)
    client.createGame({ name, quizUri, questionCount })
  }

  private async joinGame (event: SubmitEvent): Promise<void> {
    event.preventDefault()
    const form = event.currentTarget as HTMLFormElement
    const name = this.value(form, 'name')
    const lobbyId = this.value(form, 'lobbyId')
    if (!name || !lobbyId) {
      this.error = 'Enter your name and lobby code.'
      this.requestUpdate()
      return
    }
    const client = await this.connect()
    if (!client) return
    this.isHost = false
    client.joinGame({ name, lobbyId })
  }

  private startGame (): void {
    this.error = ''
    this.client?.startGame()
  }

  private submitAnswer (event: SubmitEvent): void {
    event.preventDefault()
    if (!this.state || this.state.currentQuestionIndex === null) return
    const form = event.currentTarget as HTMLFormElement
    const question = this.questionSummaries[this.state.currentQuestionIndex]
    const isOrdering = question?.typeUri.endsWith('#OrderingQuestion') ?? false
    const isMatching = question?.typeUri.endsWith('#MatchQuestion') ?? false
    const isFillInTheBlank = question?.typeUri.endsWith('#FillInTheBlankQuestion') ?? false
    const selectedOption = this.value(form, 'option')
    const textAnswers = new FormData(form).getAll('blank').map(String)
    const score = isOrdering
      ? JSON.stringify(this.orderingAnswer) === JSON.stringify(question?.items ?? []) ? 100 : 0
      : isMatching
        ? JSON.stringify(this.matchAnswer) === JSON.stringify(this.matchPairs(question)) ? 100 : 0
        : isFillInTheBlank
          ? textAnswers.length > 0 && textAnswers.every((answer, index) =>
              question?.answers?.[index]?.trim().toLowerCase() === answer.trim().toLowerCase()) ? 100 : 0
      : question?.options.length
      ? question.correctOptions.some(option => option.trim().toLowerCase() === selectedOption.trim().toLowerCase()) ? 100 : 0
      : Number(this.value(form, 'score'))
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      this.error = 'Enter a score from 0 to 100 for this answer.'
      this.requestUpdate()
      return
    }
    this.error = ''
    this.client?.submitAnswer(this.state.currentQuestionIndex, score)
    this.submittedQuestionIndex = this.state.currentQuestionIndex
    this.hintVisible = false
    this.requestUpdate()
  }

  private matchPairs (question: QuestionaireQuestionSummary | undefined): string[] {
    if (!question) return []
    return (question.leftItems ?? []).map((left, index) => `${left}|||${question.rightItems?.[index] ?? ''}`)
  }

  private renderFillInTheBlank (question: QuestionaireQuestionSummary): unknown {
    const parts = question.title.split(/(\[_{2,}\]|_{3,})/)
    let blankIndex = 0
    return parts.map(part => /^(\[_{2,}\]|_{3,})$/.test(part)
      ? html`<input class="live-quiz-blank" name="blank" type="text" aria-label=${`Blank ${++blankIndex}`} required>`
      : part)
  }

  private advanceQuestion (): void {
    this.error = ''
    this.client?.advanceQuestion()
  }

  private finishGame (): void {
    this.error = ''
    this.client?.finishGame()
  }

  private cancelGame (): void {
    this.client?.cancelGame()
  }

  private leaveGame (): void {
    this.client?.leaveGame()
    this.resetGame('You left the game.')
  }

  private resetGame (message = ''): void {
    this.client?.disconnect()
    this.client = undefined
    this.state = undefined
    this.connected = false
    this.isHost = false
    this.submittedQuestionIndex = null
    this.orderingAnswer = []
    this.matchAnswer = []
    this.chatMessages = []
    this.error = message
    this.requestUpdate()
  }

  private selectMode (mode: 'create' | 'join'): void {
    this.mode = mode
    this.error = ''
    this.requestUpdate()
  }

  private clearError (): void {
    this.error = ''
    this.requestUpdate()
  }

  private sendChatMessage (event: SubmitEvent): void {
    event.preventDefault()
    const form = event.currentTarget as HTMLFormElement
    const input = form.elements.namedItem('message') as HTMLInputElement
    this.client?.sendChatMessage(input.value)
    input.value = ''
  }

  private renderChat () {
    if (!this.state || !this.connected) return nothing
    if (!this.chatOpen) {
      return html`
        <button class="live-quiz-chat-toggle" type="button" aria-label="Open room chat" @click=${() => { this.chatOpen = true }}>
          <icon-lucide-message-circle-more aria-hidden="true"></icon-lucide-message-circle-more>
          <span>Chat with friends</span>
          ${this.chatMessages.length ? html`<b>${this.chatMessages.length}</b>` : nothing}
        </button>
      `
    }
    return html`
      <section class="live-quiz-chat" aria-label="Room chat">
        <div class="live-quiz-chat-heading"><h3>Room chat</h3><button type="button" @click=${() => { this.chatOpen = false }}>Close</button><span>${this.chatMessages.length} message${this.chatMessages.length === 1 ? '' : 's'}</span></div>
        <ol aria-live="polite">
          ${this.chatMessages.map(message => html`
            <li><strong>${message.senderName}</strong><span>${message.content}</span></li>
          `)}
        </ol>
        <form @submit=${this.sendChatMessage}>
          <input name="message" maxlength="500" autocomplete="off" placeholder="Say something to the room">
          <button class="primary" type="submit">Send</button>
        </form>
      </section>
    `
  }

  private renderCreateForm () {
    return html`
      <form class="live-quiz-form" @submit=${this.createGame}>
        <label>Display name<input name="name" required autocomplete="name"></label>
        <label>Quiz URI<input name="quizUri" required type="url" .value=${this.quizUri} ?readonly=${Boolean(this.quizUri)} placeholder="https://pod.example/quiz"></label>
        <label>Question count<input name="questionCount" required type="number" min="1" step="1" .value=${this.questionCount ? String(this.questionCount) : ''} ?readonly=${this.questionCount > 0}></label>
        <button class="primary" type="submit">Create game</button>
      </form>
    `
  }

  private renderJoinForm () {
    return html`
      <form class="live-quiz-form" @submit=${this.joinGame}>
        <label>Display name<input name="name" required autocomplete="name"></label>
        <label>Lobby code<input name="lobbyId" required autocomplete="off"></label>
        <button class="primary" type="submit">Join game</button>
      </form>
    `
  }

  private renderLobby () {
    if (!this.state) return nothing
    return html`
      <section class="live-quiz-lobby" aria-live="polite">
        <div class="live-quiz-lobby-heading">
          <div>
            <span class="eyebrow">Lobby</span>
            <h2>${this.quizTitle || 'Quiz lobby'}</h2>
            <p class="live-quiz-lobby-code">Code: <strong>${this.state.lobbyId}</strong></p>
          </div>
          <span class="status">${this.state.status}</span>
        </div>
        <p class="live-quiz-meta">${this.state.questionCount} questions · ${this.state.players.length} participant${this.state.players.length === 1 ? '' : 's'}</p>
        <ul class="live-quiz-players">
          ${this.state.players.map(player => html`<li><span>${player.name}</span><span>${player.connected ? 'Connected' : 'Disconnected'}</span></li>`)}
        </ul>
        ${this.state.status === 'playing' ? this.renderQuestion() : nothing}
        ${this.state.status === 'finished' ? this.renderResults() : nothing}
        ${this.isHost && (this.state.status === 'waiting' || this.state.status === 'playing')
          ? html`
            <div class="live-quiz-lobby-actions">
              ${this.state.status === 'waiting'
                ? html`<button class="primary" type="button" @click=${this.startGame}>Start game</button>`
                : nothing}
              <button class="secondary" type="button" @click=${this.cancelGame}>Cancel game</button>
            </div>
          `
          : this.state.status === 'waiting'
            ? html`<button class="secondary" type="button" @click=${this.leaveGame}>Leave game</button>`
            : nothing}
      </section>
    `
  }

  private renderQuestion () {
    if (!this.state || this.state.currentQuestionIndex === null) return nothing
    const questionNumber = this.state.currentQuestionIndex + 1
    const submitted = this.submittedQuestionIndex === this.state.currentQuestionIndex
    const question = this.questionSummaries[this.state.currentQuestionIndex]
    const isOrdering = question?.typeUri.endsWith('#OrderingQuestion') ?? false
    const isMatching = question?.typeUri.endsWith('#MatchQuestion') ?? false
    const isFillInTheBlank = question?.typeUri.endsWith('#FillInTheBlankQuestion') ?? false
    const allPlayersAnswered = this.state.players
      .filter(player => player.connected)
      .every(player => player.answered > this.state!.currentQuestionIndex!)
    const lastQuestion = questionNumber === this.state.questionCount
    return html`
      <section class="live-quiz-question" aria-live="polite">
        <span class="eyebrow">Question ${questionNumber} of ${this.state.questionCount}</span>
        <h3>${question?.title || `Answer question ${questionNumber}`}</h3>
        <p>${question ? `Question type: ${question.typeUri.split('#').pop() || question.typeUri}` : 'Loading the published question…'}</p>
        ${question?.hint ? html`
          <button class="live-quiz-hint-toggle" type="button" ?disabled=${submitted} @click=${() => { this.hintVisible = !this.hintVisible }}>
            ${this.hintVisible ? 'Hide hint' : 'Show hint'}
          </button>
          ${this.hintVisible ? html`<p class="live-quiz-hint"><strong>Hint:</strong> ${question.hint}</p>` : nothing}
        ` : nothing}
        <form class="live-quiz-answer-form" @submit=${this.submitAnswer}>
          ${isMatching
            ? keyed(questionNumber, html`
              <questionaire-matching-answer
                .leftItems=${question?.leftItems ?? []}
                .rightItems=${question?.rightItems ?? []}
                .answer=${this.matchAnswer}
                .disabled=${submitted}
                @questionaire-card-answer-changed=${(event: CustomEvent<{ answer: string[] }>) => {
                  event.stopPropagation()
                  if (submitted) return
                  this.matchAnswer = event.detail.answer
                  this.requestUpdate()
                }}
              ></questionaire-matching-answer>
            `)
            : isFillInTheBlank
              ? html`<div class="live-quiz-fill-in-the-blank">${this.renderFillInTheBlank(question!)}</div>`
              : isOrdering
            ? keyed(questionNumber, html`
              <questionaire-ordering-answer
                .answer=${this.orderingAnswer}
                .disabled=${submitted}
                @questionaire-card-answer-changed=${(event: CustomEvent<{ answer: string[] }>) => {
                  event.stopPropagation()
                  if (submitted) return
                  this.orderingAnswer = event.detail.answer
                  this.requestUpdate()
                }}
              ></questionaire-ordering-answer>
            `)
            : question?.options.length
            ? html`
              <fieldset ?disabled=${submitted}>
                <legend>Choose an answer</legend>
                ${question.options.map(option => html`
                  <label><input name="option" type="radio" value=${option} .checked=${false} required> ${option === 'true' ? 'True' : option === 'false' ? 'False' : option}</label>
                `)}
              </fieldset>
            `
            : html`<label>Your score<input name="score" type="number" min="0" max="100" step="1" ?disabled=${submitted} required></label>`}
          <button class="primary" type="submit" ?disabled=${submitted}>${submitted ? 'Answer recorded' : 'Record answer'}</button>
        </form>
        ${this.isHost && allPlayersAnswered && !lastQuestion
          ? html`<button class="primary" type="button" @click=${this.advanceQuestion}>Next question</button>`
          : nothing}
        ${this.isHost && allPlayersAnswered && lastQuestion
          ? html`<button class="primary" type="button" @click=${this.finishGame}>Show results</button>`
          : nothing}
      </section>
    `
  }

  private renderResults () {
    if (!this.state) return nothing
    const players = [...this.state.players].sort((left, right) => right.score - left.score)
    return html`
      <section class="live-quiz-results" aria-live="polite">
        <span class="eyebrow">Final results</span>
        <h3>Leaderboard</h3>
        <ol>
          ${players.map(player => html`<li><span>${player.name}</span><strong>${player.score}</strong></li>`)}
        </ol>
      </section>
    `
  }

  render () {
    if (this.state?.status === 'playing' || this.state?.status === 'finished') {
      return html`
        <section class="live-quiz-shell live-quiz-game-shell">
          ${this.state.status === 'finished' ? html`<header><span class="eyebrow">Live quiz</span><h1>${this.quizTitle || 'Quiz results'}</h1></header>` : nothing}
          ${this.error ? html`<p class="live-quiz-error" role="alert">${this.error}<button type="button" @click=${this.clearError}>Dismiss</button></p>` : nothing}
          ${this.state.status === 'finished' ? this.renderResults() : html`${this.renderQuestion()}${this.isHost ? html`<button class="secondary" type="button" @click=${this.cancelGame}>Cancel game</button>` : nothing}`}
        </section>
      `
    }

    return html`
      <section class="live-quiz-shell">
        <header><span class="eyebrow">Live quiz</span><h1>${this.quizTitle || 'Play together'}</h1><p>Start a lobby or join one with a code.</p></header>
        <label class="endpoint">Realtime game endpoint<input .value=${this.endpoint} @input=${(event: InputEvent) => { this.endpoint = (event.target as HTMLInputElement).value }} type="url" required></label>
        <div class="live-quiz-tabs" role="tablist">
          <button type="button" class=${this.mode === 'create' ? 'active' : ''} @click=${() => this.selectMode('create')}>Create</button>
          <button type="button" class=${this.mode === 'join' ? 'active' : ''} @click=${() => this.selectMode('join')}>Join</button>
        </div>
        ${this.mode === 'create' ? this.renderCreateForm() : this.renderJoinForm()}
        ${this.error ? html`<p class="live-quiz-error" role="alert">${this.error}<button type="button" @click=${this.clearError}>Dismiss</button></p>` : nothing}
        ${this.renderLobby()}
        ${this.renderChat()}
        ${this.connected ? html`<p class="live-quiz-connected">Connected to live quiz service.</p>` : nothing}
      </section>
    `
  }
}
