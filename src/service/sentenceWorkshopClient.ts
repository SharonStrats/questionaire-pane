import { appServicesFetch } from './appServicesFetch'

export type SentenceWorkshopAssistanceLevel = 'identify' | 'hint' | 'example'
export type SentenceWorkshopCriterion = 'Grammar' | 'Sentence structure' | 'Punctuation' | 'Clarity and expression'

export interface SentenceWorkshopDimension {
  criterion: SentenceWorkshopCriterion
  status: 'clear' | 'suggestion' | 'needs-work'
  summary: string
  explanation: string
}

export interface SentenceWorkshopResponse {
  sentenceIndex: number
  originalSentence: string
  dimensions: SentenceWorkshopDimension[]
  primaryIssue: string
  hint: string
  exampleRevision: string
  revisionFeedback?: string
  revisionReady: boolean
}

export class SentenceWorkshopError extends Error {
  constructor (message: string, readonly code: 'network' | 'http' | 'malformed') {
    super(message)
    this.name = 'SentenceWorkshopError'
  }
}

function isResponse (value: unknown): value is SentenceWorkshopResponse {
  if (!value || typeof value !== 'object') return false
  const result = value as Record<string, unknown>
  return Number.isInteger(result.sentenceIndex) &&
    typeof result.originalSentence === 'string' &&
    Array.isArray(result.dimensions) && result.dimensions.length === 4 &&
    result.dimensions.every(item => {
      if (!item || typeof item !== 'object') return false
      const dimension = item as Record<string, unknown>
      return typeof dimension.criterion === 'string' &&
        ['clear', 'suggestion', 'needs-work'].includes(String(dimension.status)) &&
        typeof dimension.summary === 'string' &&
        typeof dimension.explanation === 'string'
    }) &&
    typeof result.primaryIssue === 'string' &&
    typeof result.hint === 'string' &&
    typeof result.exampleRevision === 'string' &&
    (result.revisionFeedback === undefined || typeof result.revisionFeedback === 'string') &&
    typeof result.revisionReady === 'boolean'
}

export class SentenceWorkshopClient {
  private readonly url: string
  private readonly requestFetch: typeof globalThis.fetch

  constructor (options: { endpoint: string, fetch?: typeof globalThis.fetch }) {
    this.url = `${options.endpoint.replace(/\/+$/, '')}/api/feedback/sentence-workshop`
    this.requestFetch = options.fetch ?? appServicesFetch(options.endpoint)
  }

  async assess (input: {
    paragraph: string
    assignment: string
    grade: number
    paragraphAssessment?: { score?: number, feedback?: string }
    sentence: string
    sentenceIndex: number
    sentenceCount: number
    assistanceLevel: SentenceWorkshopAssistanceLevel
    revision?: string
  }): Promise<SentenceWorkshopResponse> {
    let response: Response
    try {
      response = await this.requestFetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input)
      })
    } catch (error) {
      throw new SentenceWorkshopError(error instanceof Error ? error.message : 'Unable to reach the AI feedback service.', 'network')
    }
    if (!response.ok) {
      let message = `Sentence Workshop failed with HTTP ${response.status}`
      try {
        const body = await response.json() as { message?: unknown }
        if (typeof body.message === 'string') message = body.message
      } catch {
        // Keep the HTTP status when the service did not return JSON.
      }
      throw new SentenceWorkshopError(message, 'http')
    }
    const result: unknown = await response.json()
    if (!isResponse(result)) throw new SentenceWorkshopError('Sentence Workshop returned malformed feedback.', 'malformed')
    return result
  }
}
