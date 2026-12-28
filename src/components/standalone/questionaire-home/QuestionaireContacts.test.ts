// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { Fetcher, graph, sym, UpdateManager } from 'rdflib'
import { ns } from 'solid-ui'
import QuestionaireContacts from './QuestionaireContacts'

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

async function openContacts (missingBook = false) {
  const store = graph()
  const fetcher = new Fetcher(store)
  const updater = new UpdateManager(store)
  const user = sym('https://pod.example/profile/card#me')
  const book = sym('https://pod.example/questionnaire-contacts/index.ttl#this')
  const index = sym('https://pod.example/questionnaire-contacts/groups.ttl')
  store.add(user, sym('http://www.w3.org/ns/pim/space#storage'), sym('https://pod.example/'), user.doc())
  store.add(book, ns.rdf('type'), ns.vcard('AddressBook'), book.doc())
  store.add(book, ns.vcard('groupIndex'), index, book.doc())
  const load = vi.spyOn(fetcher, 'load').mockResolvedValue(new Response())
  if (missingBook) load.mockRejectedValueOnce(new Error('404 Not Found'))
  const put = vi.spyOn(fetcher, 'webOperation').mockResolvedValue(new Response())
  const update = vi.spyOn(updater, 'update').mockImplementation(async (_deleted, inserted) => {
    for (const statement of inserted ?? []) store.add(statement)
  })
  const contacts = new QuestionaireContacts()
  contacts.store = Object.assign(store, { fetcher, updater })
  contacts.user = user
  document.body.append(contacts)
  const root = contacts.shadowRoot!
  await vi.waitFor(() => expect(root.querySelector('.questionaire-contacts-groups > .outline')).not.toBeNull())
  const trigger = root.querySelector<HTMLButtonElement>('.questionaire-contacts-groups > .outline')!
  trigger.click()
  await contacts.updateComplete
  return { root, trigger, contacts, update, put }
}

it('replaces the empty state with an inline form and restores it on Cancel without saving', async () => {
  const { root, contacts, trigger, update, put } = await openContacts(true)
  const panel = root.querySelector('.questionaire-contacts-group')!
  expect(panel.querySelector('h3')?.textContent).toBe('Create a group')
  expect(root.querySelectorAll('solid-ui-dialog')).toHaveLength(1)
  expect(root.activeElement).toBe(panel.querySelector('input'))
  panel.querySelector<HTMLButtonElement>('form button[type="button"]')!.click()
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
