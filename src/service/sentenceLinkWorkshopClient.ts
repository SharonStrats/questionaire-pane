import { appServicesFetch } from './appServicesFetch'
import { workshopFeedbackHttpMessage, workshopFeedbackSignal, workshopFeedbackTimeout } from './sentenceWorkshopFeedbackError'

export type SentenceLinkWorkshopAssistanceLevel = 'identify' | 'hint' | 'example'

export interface SentenceLinkWorkshopResponse {
  overallFeedback: string
  focus: string
  hint: string
  exampleRevision: string
  revisionFeedback?: string
  revisionReady: boolean
}

export class SentenceLinkWorkshopError extends Error {
  constructor (message: string, readonly code: 'network' | 'http' | 'malformed') {
    super(message)
    this.name = 'SentenceLinkWorkshopError'
  }
}

function isResponse (value: unknown): value is SentenceLinkWorkshopResponse {
  if (!value || typeof value !== 'object') return false
  const result = value as Record<string, unknown>
  return typeof result.overallFeedback === 'string' &&
    typeof result.focus === 'string' &&
    typeof result.hint === 'string' &&
    typeof result.exampleRevision === 'string' &&
    (result.revisionFeedback === undefined || typeof result.revisionFeedback === 'string') &&
    typeof result.revisionReady === 'boolean'
}

export class SentenceLinkWorkshopClient {
  private readonly url: string
  private readonly requestFetch: typeof globalThis.fetch

  constructor (options: { endpoint: string, fetch?: typeof globalThis.fetch }) {
    this.url = `${options.endpoint.replace(/\/+$/, '')}/api/feedback/sentence-link-workshop`
    this.requestFetch = options.fetch ?? appServicesFetch(options.endpoint)
  }

  async assess (input: {
    paragraph: string
    assignment: string
    grade: number
    paragraphAssessment?: { score?: number, feedback?: string }
    reviewedSentences: Array<{ position: number, text: string }>
    assistanceLevel: SentenceLinkWorkshopAssistanceLevel
    revision?: string
  }): Promise<SentenceLinkWorkshopResponse> {
    let response: Response
    const signal = workshopFeedbackSignal()
    try {
      response = await this.requestFetch(this.url, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input)
      })
    } catch (error) {
      throw new SentenceLinkWorkshopError(
        signal.aborted ? workshopFeedbackTimeout
          : error instanceof Error ? error.message : 'Unable to reach the AI feedback service.',
        'network'
      )
    }
    if (!response.ok) {
      throw new SentenceLinkWorkshopError(await workshopFeedbackHttpMessage(response), 'http')
    }
    const result: unknown = await response.json()
    if (!isResponse(result)) {
      throw new SentenceLinkWorkshopError('Sentence linking review returned malformed feedback.', 'malformed')
    }
    return result
  }
}
