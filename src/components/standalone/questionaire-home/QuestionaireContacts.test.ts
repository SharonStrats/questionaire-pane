// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { Fetcher, graph, literal, sym, UpdateManager } from 'rdflib'
import { ns } from 'solid-ui'
import QuestionaireContacts from './QuestionaireContacts'

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

async function openContacts (missingBook = false, withGroup = false) {
  const store = graph()
  const fetcher = new Fetcher(store)
  const updater = new UpdateManager(store)
  const user = sym('https://pod.example/profile/card#me')
  const book = sym('https://pod.example/Questionnaires/QuestionaireContacts/index.ttl#this')
  const index = sym('https://pod.example/Questionnaires/QuestionaireContacts/groups.ttl')
  const people = sym('https://pod.example/Questionnaires/QuestionaireContacts/people.ttl')
  const group = sym('https://pod.example/Questionnaires/QuestionaireContacts/Group/English.ttl#this')
  store.add(user, sym('http://www.w3.org/ns/pim/space#storage'), sym('https://pod.example/'), user.doc())
  if (!missingBook) store.add(book, ns.rdf('type'), ns.vcard('AddressBook'), book.doc())
  store.add(book, ns.vcard('groupIndex'), index, book.doc())
  store.add(book, ns.vcard('nameEmailIndex'), people, book.doc())
  if (withGroup) {
    store.add(book, ns.vcard('includesGroup'), group, index)
    store.add(group, ns.vcard('fn'), literal('English'), group.doc())
    store.add(group, ns.rdf('type'), ns.vcard('Group'), group.doc())
  }
  const load = vi.spyOn(fetcher, 'load').mockResolvedValue(new Response())
  if (missingBook) load.mockRejectedValueOnce(new Error('404 Not Found'))
  const put = vi.spyOn(fetcher, 'webOperation').mockResolvedValue(new Response())
  const update = vi.spyOn(updater, 'update').mockImplementation(async (_deleted, inserted) => {
    for (const statement of inserted ?? []) store.add(statement)
  })
  const contacts = new QuestionaireContacts()
  contacts.store = Object.assign(store, { fetcher, updater })
  contacts.user = user
  contacts.workspaceUrl = 'https://pod.example/Questionnaires/'
  document.body.append(contacts)
  const root = contacts.shadowRoot!
  await vi.waitFor(() => expect(root.querySelector('.questionaire-contacts-groups > .outline')).not.toBeNull())
  const trigger = root.querySelector<HTMLElement>('.questionaire-contacts-groups > .outline')!
  trigger.click()
  await contacts.updateComplete
  return { root, trigger, contacts, update, put, store, people, load }
}

  it('reads only the Questionnaire address book and shows the first group without waiting for another group', async () => {
    const store = graph()
    const fetcher = new Fetcher(store)
    const user = sym('https://pod.example/profile/card#me')
    const base = 'https://pod.example/Questionnaires/QuestionaireContacts/'
    const book = sym(`${base}index.ttl#this`)
    const groups = sym(`${base}groups.ttl`)
    const people = sym(`${base}people.ttl`)
    const first = sym(`${base}Group/English.ttl#this`)
    const slow = sym(`${base}Group/Math.ttl#this`)
    const unrelated = sym('https://pod.example/other-address-book/Group/History.ttl#this')
    const person = sym(`${base}Person/example/index.ttl#this`)
    store.add(user, sym('http://www.w3.org/ns/pim/space#storage'), sym('https://pod.example/'), user.doc())
    const response = new Response()
    let finishGroups!: () => void
    const pendingGroups = new Promise<Response>(resolve => { finishGroups = () => resolve(response) })
    let finishSlow!: () => void
    const pendingSlow = new Promise<Response>(resolve => { finishSlow = () => resolve(response) })
    const load = vi.spyOn(fetcher, 'load').mockImplementation(async resource => {
      if (typeof resource === 'string' || Array.isArray(resource)) throw new Error('Expected an RDF document')
      if (book.doc().equals(resource)) {
        store.add(book, ns.rdf('type'), ns.vcard('AddressBook'), book.doc())
        store.add(book, ns.vcard('groupIndex'), groups, book.doc())
        store.add(book, ns.vcard('nameEmailIndex'), people, book.doc())
      } else if (groups.equals(resource)) {
        store.add(book, ns.vcard('includesGroup'), first, groups)
        store.add(book, ns.vcard('includesGroup'), slow, groups)
        store.add(book, ns.vcard('includesGroup'), unrelated, groups)
        store.add(slow, ns.vcard('fn'), literal('Math'), groups)
        return pendingGroups
      } else if (people.equals(resource)) {
        store.add(person, ns.vcard('fn'), literal('https://pod.example/dimitri/profile/card#me'), people)
      } else if (first.doc().equals(resource)) {
        store.add(first, ns.vcard('fn'), literal('English'), first.doc())
        store.add(first, ns.vcard('hasMember'), person, first.doc())
      } else if (slow.doc().equals(resource)) {
        return pendingSlow
      } else {
        throw new Error('Unexpected read outside the Questionnaire address book')
      }
      return response
    })
    const contacts = new QuestionaireContacts()
    contacts.store = Object.assign(store, { fetcher, updater: new UpdateManager(store) })
    contacts.user = user
    contacts.workspaceUrl = 'https://pod.example/Questionnaires/'
    document.body.append(contacts)
    const root = contacts.shadowRoot!
    try {
      await vi.waitFor(() => {
        expect(load).toHaveBeenCalledWith(people, undefined)
        expect(load).toHaveBeenCalledWith(groups, undefined)
      })
      finishGroups()
      await vi.waitFor(() => expect(root.querySelector('.questionaire-contacts-name')?.textContent).toBe('dimitri'))
      expect(root.querySelector('.questionaire-contacts-group header p')?.textContent).toBe('1 contact')
      expect(load.mock.calls.map(([resource]) => resource)).toEqual([
        book.doc(), people, groups, first.doc(), slow.doc()
      ])
      Array.from(root.querySelectorAll<HTMLElement>('solid-ui-button')).find(button => button.textContent?.includes('Math'))!.click()
      await contacts.updateComplete
      expect(root.querySelector('.questionaire-contacts-group [role="status"]')?.textContent).toContain('Loading contacts')
      finishSlow()
      await vi.waitFor(() => expect(root.querySelector('.questionaire-contacts-empty h4')?.textContent).toBe('This group is empty'))
    } finally {
      finishGroups()
      finishSlow()
    }
  })
it('replaces the empty state with an inline form and restores it on Cancel without saving', async () => {
  const { root, contacts, trigger, update, put } = await openContacts(true)
  const panel = root.querySelector('.questionaire-contacts-group')!
  expect(panel.querySelector('h3')?.textContent).toBe('Create a group')
  expect(root.querySelectorAll('solid-ui-dialog')).toHaveLength(1)
  expect(root.activeElement).toBe(panel.querySelector('input'))
  panel.querySelector<HTMLElement>('form solid-ui-button[type="button"]')!.click()
  await contacts.updateComplete
  expect(panel.textContent).toContain('Start with a group')
  expect(root.activeElement).toBe(trigger)
  expect(update).not.toHaveBeenCalled()
  expect(put).not.toHaveBeenCalled()
})

it('keeps the inline form open on a failed save and selects the group after retrying', async () => {
  const { root, update } = await openContacts()
  const form = root.querySelector<HTMLFormElement>('form')!
  form.querySelector('input')!.value = 'English class'
  update.mockRejectedValueOnce(new Error('Pod write failed'))
  form.requestSubmit()
  await vi.waitFor(() => expect(form.querySelector('[role="alert"]')?.textContent).toBe('Pod write failed'))
  expect(form.querySelector('input')!.value).toBe('English class')
  form.requestSubmit()
  await vi.waitFor(() => expect(root.querySelector('.questionaire-contacts-group h3')?.textContent).toBe('English class'))
  expect(root.querySelector('.questionaire-contacts-groups .selected')?.textContent).toContain('English class')
})

it('asks before creating the address book on first group creation', async () => {
  const { root, contacts, put } = await openContacts(true)
  const form = root.querySelector<HTMLFormElement>('form')!
  form.querySelector('input')!.value = 'English class'
  form.requestSubmit()
  await contacts.updateComplete
  expect(root.querySelector('[role="dialog"]')?.textContent).toContain('Create your Questionnaire Contacts address book?')
  expect(put).not.toHaveBeenCalled()
  root.querySelector<HTMLElement>('.questionaire-contacts-confirmation solid-ui-button[variant="primary"]')!.click()
  await vi.waitFor(() => expect(root.querySelector('.questionaire-contacts-group h3')?.textContent).toBe('English class'))
  expect(put).toHaveBeenCalled()
})

it('writes a contact to separate RDF documents and updates its group count', async () => {
  const { root, contacts, update, store, people } = await openContacts(false, true)
  root.querySelector<HTMLElement>('.questionaire-contacts-groups > solid-ui-button:not(.outline)')?.click()
  await contacts.updateComplete
  root.querySelector<HTMLElement>('.questionaire-contacts-group header solid-ui-button[variant="primary"]')!.click()
  await contacts.updateComplete
  root.querySelector<HTMLInputElement>('#questionaire-contact-web-id')!.value = 'https://example.org/profile/card#me'
  root.querySelector<HTMLFormElement>('.questionaire-contacts-contact-form')!.requestSubmit()
  await vi.waitFor(() => expect(root.querySelector('[role="status"]')?.textContent).toBe('Contact added.'))
  expect(root.querySelector('.questionaire-contacts-group header p')?.textContent).toBe('1 contact')
  expect(root.querySelector('.questionaire-contacts-list')?.textContent).toContain('https://example.org/profile/card#me')
  expect(root.querySelector('.questionaire-contacts-empty')).toBeNull()
  expect(update).toHaveBeenCalledTimes(3)
  const personDocument = update.mock.calls[1][1]!.find(statement =>
    statement.predicate.equals(ns.vcard('url'))
  )!.graph
  const person = update.mock.calls[1][1]!.find(statement =>
    statement.predicate.equals(ns.vcard('url'))
  )!.subject
  const webIdUrl = store.any(person, ns.vcard('url'), undefined, personDocument) as ReturnType<typeof sym> | undefined
  expect(webIdUrl?.termType).toBe('NamedNode')
  expect(store.anyValue(webIdUrl!, ns.vcard('value'), undefined, personDocument)).toBe('https://example.org/profile/card#me')
  expect(store.anyValue(person, ns.vcard('fn'), undefined, people)).toBe('example.org')
})

it('does not save a contact whose WebID profile cannot be loaded', async () => {
  const { root, contacts, update, load } = await openContacts(false, true)
  root.querySelector<HTMLElement>('.questionaire-contacts-groups > solid-ui-button:not(.outline)')?.click()
  await contacts.updateComplete
  root.querySelector<HTMLElement>('.questionaire-contacts-group header solid-ui-button[variant="primary"]')!.click()
  await contacts.updateComplete
  root.querySelector<HTMLInputElement>('#questionaire-contact-web-id')!.value = 'https://typo.example/dimitri/profile/card#me'
  load.mockRejectedValueOnce(new Error('Failed to fetch'))
  root.querySelector<HTMLFormElement>('.questionaire-contacts-contact-form')!.requestSubmit()
  await vi.waitFor(() => expect(root.querySelector('[role="alert"]')?.textContent).toContain('Check that the WebID is spelled correctly'))
  expect(update).not.toHaveBeenCalled()
})
