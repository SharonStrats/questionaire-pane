import type { LiveStore, NamedNode } from 'rdflib'

export async function prepareQuestionImage (file: File): Promise<File> {
  if (/\.(heic|heif)$/i.test(file.name) || /^image\/hei[cf](-sequence)?$/i.test(file.type)) {
    const { default: heic2any } = await import('heic2any')
    const result = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 })
    const image = Array.isArray(result) ? result[0] : result
    if (!image || image.size === 0) {
      throw new Error('The HEIC image could not be converted. Try exporting it as JPEG.')
    }
    const name = file.name.replace(/\.(heic|heif)$/i, '')
    return new File([image], `${name}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified })
  }

  if (file.type.startsWith('image/')) return file

  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  const imageTypes: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    avif: 'image/avif',
    bmp: 'image/bmp',
    svg: 'image/svg+xml'
  }
  const type = imageTypes[extension]
  if (type && (!file.type || file.type === 'application/octet-stream')) {
    return new File([file], file.name, { type, lastModified: file.lastModified })
  }
  throw new Error('Choose an image file, such as JPEG, PNG, HEIC, or HEIF.')
}

function questionnaireBaseUrl (question: NamedNode): string {
  const questionsMarker = '/draft/questions/'
  const markerIndex = question.doc().uri.indexOf(questionsMarker)
  if (markerIndex < 0) {
    throw new Error(`Question is not in a questionnaire draft: ${question.doc().uri}`)
  }
  return question.doc().uri.slice(0, markerIndex + 1)
}

/**
 * Uploads a prepared image through the authenticated Pod fetcher.
 * The returned URL is suitable for storing as disco:image.
 */
export async function uploadQuestionImage (store: LiveStore, question: NamedNode, file: File): Promise<string> {
  const fetcher = store.fetcher
  if (!fetcher) {
    throw new Error('Missing fetcher on questionnaire store')
  }

  const imagesUrl = `${questionnaireBaseUrl(question)}images/`
  const imageUrl = `${imagesUrl}${encodeURIComponent(file.name)}`
  const response = await fetcher._fetch(imageUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type },
    body: file,
    credentials: 'include'
  })
  if (!response.ok) {
    throw new Error(response.status === 413
      ? 'The image could not be uploaded because the Pod storage quota was exceeded.'
      : `Unable to upload image (HTTP ${response.status}).`)
  }
  return imageUrl
}
