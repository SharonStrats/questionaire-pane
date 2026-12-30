// @vitest-environment happy-dom
import { graph, literal, st, sym } from 'rdflib'
import { describe, expect, it, vi } from 'vitest'
import { addFriend, loadFriendSummaries, personLabel, removeFriend } from './socialFriends'

const knows = sym('http://xmlns.com/foaf/0.1/knows')
const me = sym('https://pod.example/profile/card#me')
const friend = sym('https://pod.example/dimitri/profile/card#me')

function writableStore () {
  const store = graph() as any
  store.fetcher = { load: vi.fn().mockResolvedValue(undefined), unload: vi.fn() }
  store.updater = { editable: vi.fn().mockReturnValue(true), update: vi.fn().mockResolvedValue(undefined) }
  return store
}

describe('personLabel', () => {
  it('uses the profile name', () => {
    const store = graph() as any
    store.add(friend, sym('http://www.w3.org/2006/vcard/ns#fn'), literal('Dimitri Example'), friend.doc())

    expect(personLabel(store, friend)).toBe('Dimitri Example')
  })

  it('falls back to the profile-header label for an unnamed WebID', () => {
    expect(personLabel(graph() as any, friend)).toBe('dimitri')
  })
})

describe('loadFriendSummaries', () => {
  it('loads a profile photo when one is available', async () => {
    const store = writableStore()
    store.add(st(me, knows, friend, me.doc()))
    store.add(st(friend, sym('http://xmlns.com/foaf/0.1/img'), sym('https://pod.example/dimitri/photo.png'), friend.doc()))

    const [summary] = await loadFriendSummaries(store, me)
    expect(summary.photo).toBe('https://pod.example/dimitri/photo.png')
  })
})

describe('addFriend', () => {
  it('does not add a WebID whose profile cannot be loaded', async () => {
    const store = writableStore()
    store.fetcher.load.mockImplementation(async (doc: { uri: string }) => {
      if (doc.uri === friend.doc().uri) throw new Error('Failed to fetch')
    })

    await expect(addFriend(store, me, friend.uri)).rejects.toThrow('Check that the WebID is spelled correctly')
    expect(store.updater.update).not.toHaveBeenCalled()
  })
})

describe('removeFriend', () => {
  it('deletes the foaf:knows link from the profile', async () => {
    const store = writableStore()
    store.add(st(me, knows, friend, me.doc()))

    await removeFriend(store, me, friend.uri)
    const [deletions, insertions] = store.updater.update.mock.calls[0]
    expect(deletions).toHaveLength(1)
    expect(deletions[0].object.value).toBe(friend.uri)
    expect(insertions).toEqual([])
  })
})
