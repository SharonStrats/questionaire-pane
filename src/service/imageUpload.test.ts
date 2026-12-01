// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Fetcher, graph, sym, UpdateManager } from 'rdflib'
import { prepareQuestionImage, uploadQuestionImage } from './imageUpload'

const convert = vi.hoisted(() => vi.fn())
vi.mock('heic2any', () => ({ default: convert }))

beforeEach(() => vi.clearAllMocks())

describe('question image preparation', () => {
  it('converts a HEIC file with no MIME type into a named JPEG', async () => {
    const file = new File(['heic'], 'IMG_8202.HEIC')
    convert.mockResolvedValue(new Blob(['jpeg'], { type: 'image/jpeg' }))
    const result = await prepareQuestionImage(file)
    expect(convert).toHaveBeenCalledWith({ blob: file, toType: 'image/jpeg', quality: 0.9 })
    expect(result.name).toBe('IMG_8202.jpg')
    expect(result.type).toBe('image/jpeg')
    expect(await result.text()).toBe('jpeg')
  })

  it('preserves ordinary images and supplies missing MIME metadata', async () => {
    const png = new File(['png'], 'photo.png', { type: 'image/png' })
    expect(await prepareQuestionImage(png)).toBe(png)
    expect((await prepareQuestionImage(new File(['png'], 'photo.PNG'))).type).toBe('image/png')
    expect(convert).not.toHaveBeenCalled()
  })

  it('rejects non-images and surfaces decoder errors', async () => {
    await expect(prepareQuestionImage(new File(['text'], 'message.txt'))).rejects.toThrow('Choose an image')
    convert.mockRejectedValue(new Error('Invalid HEIC data'))
    await expect(prepareQuestionImage(new File(['bad'], 'photo.heif'))).rejects.toThrow('Invalid HEIC data')
  })
})

describe('question image upload', () => {
  it('uploads image bytes using the authenticated fetcher', async () => {
    const store = graph()
    const fetcher = new Fetcher(store)
    const liveStore = Object.assign(store, { fetcher, updater: new UpdateManager(store) })
    const fetch = vi.spyOn(fetcher, '_fetch').mockResolvedValue(new Response(null, { status: 201 }))
    const file = new File(['jpeg'], 'IMG 8202.jpg', { type: 'image/jpeg' })
    const uri = await uploadQuestionImage(liveStore, sym('https://pod.example/quiz/draft/questions/q1.ttl#this'), file)
    expect(uri).toBe('https://pod.example/quiz/images/IMG%208202.jpg')
    expect(fetch).toHaveBeenCalledWith(uri, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: file,
      credentials: 'include'
    })
  })

  it('rejects failed uploads instead of leaving them pending', async () => {
    const store = graph()
    const fetcher = new Fetcher(store)
    const liveStore = Object.assign(store, { fetcher, updater: new UpdateManager(store) })
    vi.spyOn(fetcher, '_fetch').mockResolvedValue(new Response(null, { status: 413 }))
    await expect(uploadQuestionImage(liveStore, sym('https://pod.example/quiz/draft/questions/q1.ttl#this'),
      new File(['png'], 'photo.png', { type: 'image/png' }))).rejects.toThrow('storage quota')
  })
})
