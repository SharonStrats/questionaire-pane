import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import { sym, st, literal, type LiveStore, type NamedNode } from 'rdflib'
import { ns } from 'solid-ui'

import 'solid-ui/components/button'
import '~icons/lucide/users'
import '~icons/lucide/plus'

const storagePredicate = sym('http://www.w3.org/ns/pim/space#storage')
const addressBookClass = ns.vcard('AddressBook')
const groupClass = ns.vcard('Group')

@customElement('questionaire-contacts')
export default class QuestionaireContacts extends WebComponent {
  @property({ attribute: false })
  accessor store: LiveStore | undefined

  @property({ attribute: false })
  accessor user: NamedNode | undefined

  private book: NamedNode | undefined
  private groups: NamedNode[] = []
  private status = ''
  private error = ''
  private loading = true
  private setupOpen = false
  private editorOpen = false
  private editorMode: 'group' | 'contact' = 'group'

  connectedCallback (): void {
    super.connectedCallback()
    void this.loadBook()
  }

  private get storageUrl (): string | undefined {
    if (!this.store || !this.user) return undefined
    const storage = this.store.any(this.user, storagePredicate, undefined, this.user.doc()) as NamedNode | undefined
    return storage?.termType === 'NamedNode' ? storage.uri : undefined
  }

  private async loadBook (): Promise<void> {
    this.loading = true
    this.error = ''
    const storageUrl = this.storageUrl
    if (!this.store || !this.user || !storageUrl) {
      this.loading = false
      this.error = 'Your profile does not advertise a storage container.'
      return
    }

    const book = sym(`${storageUrl.replace(/\/+$/, '')}/questionnaire-contacts/index.ttl#this`)
    try {
      await this.store.fetcher.load(book.doc())
      if (!this.store.holds(book, ns.rdf('type'), addressBookClass, book.doc())) {
        throw new Error('The questionnaire contacts address book has an invalid format.')
      }
      this.book = book
      await this.loadGroups()
    } catch (error) {
      this.book = undefined
      this.groups = []
      const message = error instanceof Error ? error.message : ''
      if (!/404|not found|not found/i.test(message)) {
        this.error = message || 'Unable to load the Questionnaire Contacts address book.'
      }
    } finally {
      this.loading = false
      this.requestUpdate()
    }
  }

  private async loadGroups (): Promise<void> {
    if (!this.store || !this.book) return
    const index = this.store.any(this.book, ns.vcard('groupIndex'), undefined, this.book.doc()) as NamedNode | undefined
    if (index?.termType !== 'NamedNode') return
    try {
      await this.store.fetcher.load(index)
    } catch {
      this.groups = []
      return
    }
    this.groups = this.store.each(this.book, ns.vcard('includesGroup'), undefined, index)
      .filter(term => term.termType === 'NamedNode')
      .map(term => term as NamedNode)
  }

  private async createAddressBook (): Promise<void> {
    const storageUrl = this.storageUrl
    if (!this.store || !this.user || !storageUrl) return
    const base = `${storageUrl.replace(/\/+$/, '')}/questionnaire-contacts/`
    const index = `${base}index.ttl`
    this.status = 'Creating your Questionnaire Contacts address book…'
    this.error = ''
    try {
      await Promise.all([
        this.store.fetcher.webOperation('PUT', index, {
          contentType: 'text/turtle',
          data: `@prefix vcard: <http://www.w3.org/2006/vcard/ns#>.\n@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>.\n<#this> a vcard:AddressBook; vcard:nameEmailIndex <people.ttl>; vcard:groupIndex <groups.ttl>.`
        }),
        this.store.fetcher.webOperation('PUT', `${base}people.ttl`, {
          contentType: 'text/turtle',
          data: ''
        }),
        this.store.fetcher.webOperation('PUT', `${base}groups.ttl`, {
          contentType: 'text/turtle',
          data: ''
        })
      ])
      this.setupOpen = false
      await this.loadBook()
      this.status = 'Your Questionnaire Contacts address book is ready.'
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to create the address book.'
    } finally {
      this.requestUpdate()
    }
  }

  private openEditor (mode: 'group' | 'contact'): void {
    this.editorMode = mode
    this.editorOpen = true
    this.requestUpdate()
  }

  private async saveGroup (event: Event): Promise<void> {
    event.preventDefault()
    if (!this.store || !this.book) return
    const form = event.target as HTMLFormElement
    const name = new FormData(form).get('name')?.toString().trim()
    if (!name) return
    const index = this.store.any(this.book, ns.vcard('groupIndex'), undefined, this.book.doc()) as NamedNode | undefined
    if (index?.termType !== 'NamedNode') return
    const group = sym(`${(this.book.dir() as NamedNode).uri}Group/${encodeURIComponent(name)}.ttl#this`)
    const statements = [
      st(this.book, ns.vcard('includesGroup'), group, index),
      st(group, ns.rdf('type'), groupClass, index),
      st(group, ns.vcard('fn'), literal(name), index),
      st(group, ns.rdf('type'), groupClass, group.doc()),
      st(group, ns.vcard('fn'), literal(name), group.doc())
    ]
    await this.store.updater.update([], statements)
    this.editorOpen = false
    await this.loadGroups()
    this.requestUpdate()
  }

  private async saveContact (event: Event): Promise<void> {
    event.preventDefault()
    if (!this.store || !this.book || !this.groups.length) return
    const form = event.target as HTMLFormElement
    const webId = new FormData(form).get('webId')?.toString().trim()
    const groupUri = new FormData(form).get('group')?.toString()
    if (!webId || !groupUri) return
    const people = this.store.any(this.book, ns.vcard('nameEmailIndex'), undefined, this.book.doc()) as NamedNode | undefined
    if (people?.termType !== 'NamedNode') return
    const person = sym(`${(this.book.dir() as NamedNode).uri}Person/${crypto.randomUUID()}/index.ttl#this`)
    const group = sym(groupUri)
    await this.store.updater.update([], [
      st(person, ns.vcard('inAddressBook'), this.book, people),
      st(person, ns.vcard('fn'), literal(webId), people),
      st(person, ns.rdf('type'), ns.vcard('Individual'), person.doc() as NamedNode),
      st(person, ns.vcard('fn'), literal(webId), person.doc() as NamedNode),
      st(person, ns.owl('sameAs'), sym(webId), person.doc() as NamedNode),
      st(group, ns.vcard('hasMember'), person, group.doc())
    ])
    this.editorOpen = false
    this.status = 'Contact added.'
    this.requestUpdate()
  }

  render () {
    if (this.loading) return html`<p role="status">Loading Questionnaire Contacts…</p>`
    if (this.error) return html`<p role="alert">${this.error}</p>`
    if (!this.book) {
      return html`
        <section aria-labelledby="questionaire-contacts-heading">
          <span class="questionaire-home-kicker">Content Studio</span>
          <h1 id="questionaire-contacts-heading">Contacts</h1>
          <p>Keep a simple list of people you can assign content to.</p>
          <button type="button" @click=${() => { this.setupOpen = true; this.requestUpdate() }}>Set up Questionnaire Contacts</button>
          ${this.setupOpen ? html`
            <div role="dialog" aria-modal="true" aria-labelledby="questionaire-contacts-setup">
              <h2 id="questionaire-contacts-setup">Create Questionnaire Contacts?</h2>
              <p>This creates a dedicated address book in your Pod for contacts used by the questionnaire builder.</p>
              <button type="button" @click=${() => void this.createAddressBook()}>Continue</button>
              <button type="button" @click=${() => { this.setupOpen = false; this.requestUpdate() }}>Cancel</button>
            </div>
          ` : nothing}
        </section>
      `
    }
    return html`
      <section aria-labelledby="questionaire-contacts-heading">
        <span class="questionaire-home-kicker">Content Studio</span>
        <h1 id="questionaire-contacts-heading">Contacts</h1>
        <p>Choose a group before adding a WebID contact.</p>
        <div>
          <button type="button" @click=${() => this.openEditor('group')}><icon-lucide-plus aria-hidden="true"></icon-lucide-plus>Add group</button>
          <button type="button" ?disabled=${this.groups.length === 0} @click=${() => this.openEditor('contact')}><icon-lucide-users aria-hidden="true"></icon-lucide-users>Add contact</button>
        </div>
        ${this.groups.length ? html`<ul>${this.groups.map(group => html`<li>${this.store!.any(group, ns.vcard('fn'), undefined, group.doc())?.value ?? group.uri}</li>`)}</ul>` : html`<p>No groups yet. Add a group to begin.</p>`}
        ${this.status ? html`<p role="status">${this.status}</p>` : nothing}
        ${this.editorOpen ? this.renderEditor() : nothing}
      </section>
    `
  }

  private renderEditor () {
    return html`
      <div role="dialog" aria-modal="true" aria-labelledby="questionaire-contacts-editor">
        <h2 id="questionaire-contacts-editor">${this.editorMode === 'group' ? 'Add group' : 'Add contact'}</h2>
        ${this.editorMode === 'group' ? html`
          <form @submit=${(event: Event) => void this.saveGroup(event)}>
            <label>Group name <input name="name" required></label>
            <button type="submit">Save group</button>
          </form>
        ` : html`
          <form @submit=${(event: Event) => void this.saveContact(event)}>
            <label>WebID <input name="webId" type="url" required placeholder="https://example.com/profile/card#me"></label>
            <label>Group <select name="group" required>${this.groups.map(group => html`<option value=${group.uri}>${this.store!.any(group, ns.vcard('fn'), undefined, group.doc())?.value ?? group.uri}</option>`)}</select></label>
            <button type="submit">Save contact</button>
          </form>
        `}
        <button type="button" @click=${() => { this.editorOpen = false; this.requestUpdate() }}>Cancel</button>
      </div>
    `
  }
}
