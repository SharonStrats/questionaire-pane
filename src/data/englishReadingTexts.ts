export type EnglishReadingId = 'the-open-window' | 'the-telltale-heart'

export interface EnglishReadingText {
  id: EnglishReadingId
  title: string
  author: string
  textUrl: string
  sourceUrl: string
  note: string
}

export const englishReadingTexts: Record<EnglishReadingId, EnglishReadingText> = {
  'the-open-window': {
    id: 'the-open-window',
    title: 'The Open Window',
    author: 'Saki (H. H. Munro)',
    textUrl: 'https://standardebooks.org/ebooks/saki/short-fiction/text/the-open-window',
    sourceUrl: 'https://standardebooks.org/ebooks/saki/short-fiction',
    note: 'Public-domain text in Australia, presented from the Standard Ebooks edition.'
  },
  'the-telltale-heart': {
    id: 'the-telltale-heart',
    title: 'The Telltale Heart',
    author: 'Edgar Allan Poe',
    textUrl: 'https://standardebooks.org/ebooks/edgar-allan-poe/short-fiction/text/the-telltale-heart',
    sourceUrl: 'https://standardebooks.org/ebooks/edgar-allan-poe/short-fiction',
    note: 'Public-domain text presented from the Standard Ebooks edition.'
  }
}

export async function loadEnglishReadingText (
  reading: EnglishReadingText,
  requestFetch: typeof globalThis.fetch = globalThis.fetch
): Promise<string> {
  const response = await requestFetch(reading.textUrl)
  if (!response.ok) throw new Error(`Unable to load "${reading.title}" (HTTP ${response.status}).`)
  const markup = await response.text()
  const document = new DOMParser().parseFromString(markup, 'application/xhtml+xml')
  const paragraphs = Array.from(document.querySelectorAll('main p'))
    .map(paragraph => paragraph.textContent?.replace(/\s+/g, ' ').trim())
    .filter((paragraph): paragraph is string => Boolean(paragraph))
  if (!paragraphs.length) throw new Error(`The source text "${reading.title}" did not contain readable paragraphs.`)
  return paragraphs.join('\n\n')
}
