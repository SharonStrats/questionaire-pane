import { ns, utils } from 'solid-ui'
import { st, type LiveStore, type NamedNode } from 'rdflib'

export interface FriendSummary {
  uri: string
  name: string
  photo?: string
  nickname?: string
  jobTitle?: string
  organization?: string
  location?: string
  pronouns?: string
}

export function personLabel (store: LiveStore, person: NamedNode): string {
  const profileName = (predicate: NamedNode): string => {
    const value = store.any(person, predicate, undefined, person.doc())
    return value?.termType === 'Literal' ? value.value.trim() : ''
  }
  return profileName(ns.vcard('fn')) ||
    profileName(ns.foaf('name')) ||
    profileName(ns.foaf('nick')) ||
    utils.label(person)
}

export async function loadFriendSummaries (store: LiveStore, me: NamedNode): Promise<FriendSummary[]> {
  const friends = [...new Map(
    (store.each(me, ns.foaf('knows')) as NamedNode[])
      .filter(friend => friend.termType === 'NamedNode' && friend.uri && friend.uri !== me.uri)
      .map(friend => [friend.uri, friend])
  ).values()]
  return await Promise.all(friends.map(async friend => {
    try {
      await store.fetcher?.load(friend.doc())
    } catch {
      // Private or unavailable profiles still remain in the relationship list.
    }
    const photo = [
      store.anyValue(friend, ns.foaf('depiction')),
      store.anyValue(friend, ns.foaf('img')),
      store.anyValue(friend, ns.vcard('hasPhoto')),
      store.anyValue(friend, ns.schema('image'))
    ].find((value): value is string => typeof value === 'string' && /^https?:\/\//i.test(value))
    return {
      uri: friend.uri,
      name: personLabel(store, friend),
      photo,
      nickname: store.anyValue(friend, ns.vcard('nickname')) || store.anyValue(friend, ns.foaf('nick')) || undefined,
      jobTitle: store.anyValue(friend, ns.vcard('role')) || undefined,
      organization: store.anyValue(friend, ns.vcard('organization-name')) || undefined
    } satisfies FriendSummary
  }))
}

function validWebId (value: string): string {
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error('Enter a complete WebID URL, including https://.') }
  if (!['https:', 'http:'].includes(url.protocol) || !url.hostname) {
    throw new Error('WebIDs must use an http or https URL.')
  }
  return url.href
}

export async function addFriend (store: LiveStore, me: NamedNode, friendUri: string): Promise<void> {
  const uri = validWebId(friendUri)
  if (uri === me.uri) throw new Error('You cannot add your own WebID.')
  await store.fetcher?.load(me.doc())
  if (!store.updater.editable(me.doc().uri, store)) throw new Error('Your profile is not writable. Sign in to add friends.')
  const friend = store.sym(uri) as NamedNode
  if (store.holds(me, ns.foaf('knows'), friend, me.doc())) return
  try {
    await store.fetcher?.load(friend.doc())
  } catch {
    throw new Error(`Unable to open the profile at ${uri}. Check that the WebID is spelled correctly.`)
  }
  await store.updater.update([], [st(me, ns.foaf('knows'), friend, me.doc())])
}

export async function removeFriend (store: LiveStore, me: NamedNode, friendUri: string): Promise<void> {
  const uri = validWebId(friendUri)
  await store.fetcher?.load(me.doc())
  if (!store.updater.editable(me.doc().uri, store)) throw new Error('Your profile is not writable. Sign in to remove friends.')
  const friend = store.sym(uri) as NamedNode
  if (!store.holds(me, ns.foaf('knows'), friend, me.doc())) return
  await store.updater.update([
    st(me, ns.foaf('knows'), friend, me.doc())
  ], [])
  store.fetcher?.unload(me.doc())
  await store.fetcher?.load(me.doc())
}
