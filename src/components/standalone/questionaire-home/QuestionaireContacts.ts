import { html, nothing, type TemplateResult } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, DialogComponent } from 'solid-ui'
import { solidLogicSingleton } from 'solid-logic'
import { sym, st, literal, type LiveStore, type NamedNode } from 'rdflib'
import { ns } from 'solid-ui'
import styles from './QuestionaireContacts.styles.css'

import 'solid-ui/components/button'
import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/spinner'
import '~icons/lucide/users'
import '~icons/lucide/plus'
import '~icons/lucide/x'
import { userFacingError } from '../../../utils/errorHandling'
import { personLabel } from '../../../service/socialFriends'

const storagePredicate = sym('http://www.w3.org/ns/pim/space#storage')
const addressBookClass = ns.vcard('AddressBook')
const groupClass = ns.vcard('Group')

@customElement('questionaire-contacts')
export default class QuestionaireContacts extends DialogComponent<void> {
  static styles = styles

  @property({ attribute: false })
  accessor store: LiveStore | undefined

  @property({ attribute: false })
  accessor user: NamedNode | undefined

  private book: NamedNode | undefined
  private peopleIndex: NamedNode | undefined
  private groups: NamedNode[] = []
  @state() private accessor selectedGroupUri = ''
  @state() private accessor addingContact = false
  @state() private accessor contactWebId = ''
  @state() private accessor addingGroup = false
  @state() private accessor savingGroup = false
  @state() private accessor groupError = ''
  @state() private accessor confirmingAddressBook = false
  @state() private accessor pendingGroupName = ''
  @state() private accessor contactCounts: Record<string, number> = {}
  @state() private accessor groupLoadErrors: Record<string, string> = {}

  protected firstUpdated (): void {
    const nativeDialog = this.renderRoot.querySelector('solid-ui-dialog')?.shadowRoot?.querySelector<HTMLDialogElement>('dialog')
    if (!nativeDialog) return
    nativeDialog.style.boxSizing = 'border-box'
    nativeDialog.style.width = 'min(640px, calc(100vw - 32px))'
    nativeDialog.style.maxWidth = 'calc(100vw - 32px)'
    nativeDialog.style.maxHeight = 'calc(100vh - 32px)'
    nativeDialog.style.minWidth = '0'
    nativeDialog.style.padding = '0'
  }
  private status = ''
  private error = ''
  private loading = true
  private static readonly loadTimeoutMs = 30_000

  connectedCallback (): void {
    super.connectedCallback()
    void this.loadBook()
  }

  private get storageUrl (): string | undefined {
    if (!this.store || !this.user) return undefined
    const storage = this.store.any(this.user, storagePredicate, undefined, this.user.doc()) as NamedNode | undefined
    return storage?.termType === 'NamedNode' ? storage.uri : undefined
  }

  private async loadWithTimeout (resource: NamedNode, force = false): Promise<void> {
    if (!this.store) throw new Error('The Contacts store is unavailable.')
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        this.store.fetcher.load(resource, force ? { force: true } : undefined),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('The Contacts address book took too long to respond.')), QuestionaireContacts.loadTimeoutMs)
        })
      ])
    } finally {
      if (timer) clearTimeout(timer)
    }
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
      if (!this.store.holds(book, ns.rdf('type'), addressBookClass, book.doc())) {
        await this.loadWithTimeout(book.doc())
      }
      if (!this.store.holds(book, ns.rdf('type'), addressBookClass, book.doc())) {
        throw new Error('The questionnaire contacts address book has an invalid format.')
      }
      this.book = book
      await this.loadGroups()
      await this.registerAddressBook()
    } catch (error) {
      this.groups = []
      const message = error instanceof Error ? error.message : ''
      const failure = error && typeof error === 'object'
        ? error as { status?: number, response?: { status?: number } }
        : undefined
      const missing = !this.book && (failure?.status === 404 ||
        failure?.response?.status === 404 ||
        /404|not found/i.test(message) ||
        message === `Fetcher: <${book.doc().uri}>`)
      if (!missing) {
        this.error = userFacingError(error, 'Unable to load the Questionnaire Contacts address book.', 'Unable to load the Questionnaire Contacts address book.')
      }
    } finally {
      this.loading = false
      this.requestUpdate()
    }
  }

  private async registerAddressBook (): Promise<void> {
    if (!this.user || !this.book || this.store !== solidLogicSingleton.store) return
    const scopes = await solidLogicSingleton.typeIndex.loadTypeIndexesFor(this.user)
    await Promise.all(scopes.map(async scope => {
      const apps = await solidLogicSingleton.typeIndex.getScopedAppsFromIndex(scope, addressBookClass)
      if (apps.some(app => app.instance.uri === this.book?.uri)) return
      const registration = await solidLogicSingleton.typeIndex.registerInTypeIndex(this.book!, scope.index, addressBookClass)
      if (!registration) throw new Error(`Unable to register the Questionnaire Contacts address book in ${scope.label} type index.`)
    }))
  }

  private async loadGroups (): Promise<void> {
    if (!this.store || !this.book) return
    const store = this.store
    const book = this.book
    const index = store.any(book, ns.vcard('groupIndex'), undefined, book.doc())
    const people = store.any(book, ns.vcard('nameEmailIndex'), undefined, book.doc())
    if (index?.termType !== 'NamedNode' || people?.termType !== 'NamedNode') {
      throw new Error('The Questionnaire Contacts address book is missing its group or people index.')
    }
    const groupIndex = this.addressBookDocument(book, sym(index.value))
    this.peopleIndex = this.addressBookDocument(book, sym(people.value))
    const loadPeople = store.statementsMatching(undefined, undefined, undefined, this.peopleIndex).length
      ? Promise.resolve()
      : this.loadWithTimeout(this.peopleIndex).catch(error => {
        this.error = userFacingError(error, 'Unable to load the Questionnaire Contacts people index.', 'Unable to load the Questionnaire Contacts people index.')
        this.requestUpdate()
      })
    if (!store.holds(book, ns.vcard('includesGroup'), undefined, groupIndex)) {
      await this.loadWithTimeout(groupIndex)
    }
    this.groups = store.each(book, ns.vcard('includesGroup'), undefined, groupIndex)
      .filter(term => term.termType === 'NamedNode')
      .map(term => sym(term.value))
    if (!this.groups.some(group => group.uri === this.selectedGroupUri)) {
      this.selectedGroupUri = this.groups[0]?.uri ?? ''
    }
    const selected = this.selectedGroup()
    if (!selected) return
    const selectedLoad = this.loadGroup(store, book, selected)
    for (const group of this.groups.filter(group => !group.equals(selected))) {
      void this.loadGroup(store, book, group)
    }
    await loadPeople
    await selectedLoad
  }

  private addressBookDocument (book: NamedNode, resource: NamedNode): NamedNode {
    const directory = book.dir()
    const document = resource.doc()
    if (!directory || !new URL(document.uri).href.startsWith(directory.uri)) {
      throw new Error('A Contacts document points outside the Questionnaire address book.')
    }
    return document
  }

  private async loadGroup (store: LiveStore, book: NamedNode, group: NamedNode): Promise<void> {
    try {
      const document = this.addressBookDocument(book, group)
      if (!store.holds(group, ns.rdf('type'), groupClass, document)) {
        await this.loadWithTimeout(document)
      }
      this.contactCounts = {
        ...this.contactCounts,
        [group.uri]: store.each(group, ns.vcard('hasMember'), undefined, document).length
      }
    } catch (error) {
      this.groupLoadErrors = {
        ...this.groupLoadErrors,
        [group.uri]: userFacingError(error, 'Unable to load this contact group.', 'Unable to load this contact group.')
      }
    }
  }

  private async createAddressBook (): Promise<void> {
    const store = this.store
    const storageUrl = this.storageUrl
    if (!store || !storageUrl) throw new Error('Your profile does not advertise a storage container.')
    const base = `${storageUrl.replace(/\/+$/, '')}/questionnaire-contacts/`
    const index = `${base}index.ttl`
    await Promise.all([
      store.fetcher.webOperation('PUT', `${base}people.ttl`, { contentType: 'text/turtle', data: '' }),
      store.fetcher.webOperation('PUT', `${base}groups.ttl`, { contentType: 'text/turtle', data: '' })
    ])
    await store.fetcher.webOperation('PUT', index, {
      contentType: 'text/turtle',
      data: `@prefix vcard: <http://www.w3.org/2006/vcard/ns#>.\n<#this> a vcard:AddressBook; vcard:nameEmailIndex <people.ttl>; vcard:groupIndex <groups.ttl>.`
    })
    await this.loadWithTimeout(sym(index), true)
    this.book = sym(`${index}#this`)
    this.peopleIndex = sym(`${base}people.ttl`)
  }

  private async openGroupForm (): Promise<void> {
    this.addingContact = false
    this.groupError = ''
    this.addingGroup = true
    await this.updateComplete
    this.renderRoot.querySelector<HTMLInputElement>('#questionaire-group-name')?.focus()
  }

  private closeGroupForm (): void {
    this.addingGroup = false
    this.renderRoot.querySelector<HTMLButtonElement>('.questionaire-contacts-groups > .outline')?.focus()
  }

  private async submitGroup (event: SubmitEvent): Promise<void> {
    event.preventDefault()
    if (this.savingGroup || !(event.currentTarget instanceof HTMLFormElement)) return
    const name = new FormData(event.currentTarget).get('name')?.toString().trim()
    this.groupError = ''
    if (!name) {
      this.groupError = 'Enter a group name.'
      return
    }
    if (!this.book && !this.confirmingAddressBook) {
      this.pendingGroupName = name
      this.confirmingAddressBook = true
      return
    }
    this.savingGroup = true
    try {
      if (!this.book) await this.createAddressBook()
      await this.saveGroup(name)
    } catch (error) {
      this.groupError = error instanceof Error ? error.message : 'Unable to create the group.'
    } finally {
      this.savingGroup = false
    }
    if (!this.groupError) {
      await this.updateComplete
      this.closeGroupForm()
    }
  }

  private cancelAddressBookConfirmation (): void {
    this.confirmingAddressBook = false
    this.pendingGroupName = ''
  }

  private async confirmAddressBookCreation (): Promise<void> {
    if (!this.pendingGroupName || this.savingGroup) return
    this.savingGroup = true
    this.groupError = ''
    try {
      await this.createAddressBook()
      await this.saveGroup(this.pendingGroupName)
      this.status = `Questionnaire Contacts address book created. Group created: ${this.pendingGroupName}.`
      this.confirmingAddressBook = false
      this.pendingGroupName = ''
      await this.updateComplete
      this.closeGroupForm()
    } catch (error) {
      this.groupError = error instanceof Error ? error.message : 'Unable to create the address book.'
    } finally {
      this.savingGroup = false
    }
  }

  private renderDialog (content: TemplateResult) {
    return html`
      <solid-ui-dialog title="Contacts">
        <solid-ui-dialog-header class="contacts-header" slot="header">
          <span class="contacts-header-icon"><icon-lucide-users aria-hidden="true"></icon-lucide-users></span>
          <div class="contacts-header-copy">
            <span class="questionaire-home-kicker">Content Studio</span>
            <h2>Contacts</h2>
            <p>Create or select a group, then add contacts by WebID.</p>
          </div>
          <solid-ui-button variant="ghost" aria-label="Close contacts" @click=${() => this.close()}>
            <icon-lucide-x slot="icon" aria-hidden="true"></icon-lucide-x>
          </solid-ui-button>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          ${content}
        </solid-ui-dialog-content>
      </solid-ui-dialog>
    `
  }

  private async saveGroup (name: string): Promise<void> {
    if (!this.store || !this.book) throw new Error('The Contacts address book is unavailable.')
    const indexTerm = this.store.any(this.book, ns.vcard('groupIndex'), undefined, this.book.doc())
    const directory = this.book.dir()
    if (indexTerm?.termType !== 'NamedNode' || !directory) throw new Error('The Contacts group index is unavailable.')
    const index = sym(indexTerm.value)
    const group = sym(`${directory.uri}Group/${encodeURIComponent(name)}.ttl#this`)
    await this.store.fetcher.load(index)
    if (this.store.holds(this.book, ns.vcard('includesGroup'), group, index)) {
      throw new Error('A group with that name already exists.')
    }
    await this.store.updater.update([], [
      st(group, ns.rdf('type'), groupClass, group.doc()),
      st(group, ns.vcard('fn'), literal(name), group.doc())
    ])
    await this.store.updater.update([], [
      st(this.book, ns.vcard('includesGroup'), group, index),
      st(group, ns.rdf('type'), groupClass, index),
      st(group, ns.vcard('fn'), literal(name), index)
    ])
    this.groups = [...this.groups, group]
    this.contactCounts = { ...this.contactCounts, [group.uri]: 0 }
    this.selectedGroupUri = group.uri
    this.status = `Group created: ${name}. You can now add a WebID.`
    this.requestUpdate()
  }

  private async saveContact (formData: FormData): Promise<void> {
    this.status = ''
    this.error = ''
    if (!this.store || !this.book || !this.groups.length) {
      this.error = 'Create or select a contact group before adding a contact.'
      return
    }
    const webId = formData.get('webId')?.toString().trim()
    const groupUri = formData.get('group')?.toString()
    if (!webId || !groupUri) {
      this.error = 'Enter a WebID URL.'
      return
    }
    const people = this.store.any(this.book, ns.vcard('nameEmailIndex'), undefined, this.book.doc()) as NamedNode | undefined
    if (people?.termType !== 'NamedNode') {
      this.error = 'The Contacts people index is unavailable.'
      return
    }
    const directory = this.book.dir()
    if (directory?.termType !== 'NamedNode') {
      this.error = 'The Contacts address book directory is unavailable.'
      return
    }
    let parsedWebId: URL
    try {
      parsedWebId = new URL(webId)
      if (!['http:', 'https:'].includes(parsedWebId.protocol) || !parsedWebId.hostname) throw new Error()
    } catch {
      this.error = 'Enter a complete WebID URL, including https://.'
      return
    }
    const person = sym(`${directory.uri}Person/${crypto.randomUUID()}/index.ttl#this`)
    const personDocument = person.doc() as NamedNode
    const webIdUrl = sym(`${personDocument.uri}#webid`)
    const profile = sym(parsedWebId.href)
    try {
      await this.loadWithTimeout(profile.doc() as NamedNode)
    } catch {
      this.error = `Unable to open the profile at ${parsedWebId.href}. Check that the WebID is spelled correctly.`
      this.requestUpdate()
      return
    }
    const contactName = personLabel(this.store, profile)
    const group = sym(groupUri)
    try {
      await this.store.updater.update([], [
        st(person, ns.vcard('inAddressBook'), this.book, people),
        st(person, ns.vcard('fn'), literal(contactName), people)
      ])
      await this.store.updater.update([], [
        st(person, ns.rdf('type'), ns.vcard('Individual'), personDocument),
        st(person, ns.vcard('fn'), literal(contactName), personDocument),
        st(person, ns.vcard('url'), webIdUrl, personDocument),
        st(webIdUrl, ns.rdf('type'), ns.vcard('WebID'), personDocument),
        st(webIdUrl, ns.vcard('value'), literal(parsedWebId.href), personDocument)
      ])
      await this.store.updater.update([], [
        st(group, ns.vcard('hasMember'), person, group.doc())
      ])
      this.contactCounts = { ...this.contactCounts, [group.uri]: (this.contactCounts[group.uri] ?? 0) + 1 }
      this.status = 'Contact added.'
      this.contactWebId = ''
      this.addingContact = false
    } catch (error) {
      this.error = userFacingError(error, 'Unable to add the contact.', 'Unable to add the contact.')
    }
    this.requestUpdate()
  }

  private selectedGroup (): NamedNode | undefined {
    return this.groups.find(group => group.uri === this.selectedGroupUri)
  }

  private groupName (group: NamedNode): string {
    const index = this.book ? this.store?.any(this.book, ns.vcard('groupIndex'), undefined, this.book.doc()) : undefined
    return this.store?.any(group, ns.vcard('fn'), undefined, group.doc())?.value ??
      (index?.termType === 'NamedNode' ? this.store?.any(group, ns.vcard('fn'), undefined, sym(index.value).doc())?.value : undefined) ?? group.uri
  }

  private selectedGroupMembers (): NamedNode[] {
    const group = this.selectedGroup()
    if (!this.store || !group) return []
    return this.store.each(group, ns.vcard('hasMember'), undefined, group.doc())
      .filter(term => term.termType === 'NamedNode')
      .map(term => term as NamedNode)
  }

  private contactLabel (person: NamedNode): string {
    if (!this.store) return person.uri
    const fromPeopleIndex = this.peopleIndex
      ? this.store.any(person, ns.vcard('fn'), undefined, this.peopleIndex)?.value
      : undefined
    const fromPersonDocument = this.store.any(person, ns.vcard('fn'), undefined, person.doc())?.value
    const directLabel = [fromPersonDocument, fromPeopleIndex].find(value =>
      typeof value === 'string' && value.trim() && !/^https?:\/\//i.test(value)
    )
    if (directLabel) return directLabel
    if (typeof fromPeopleIndex === 'string') return personLabel(this.store, sym(fromPeopleIndex))
    return personLabel(this.store, person)
  }

  private contactWebIdValue (person: NamedNode): string {
    if (!this.store) return person.uri
    const urlNode = this.store.each(person, ns.vcard('url'), undefined, person.doc())
      .find((node): node is NamedNode =>
        node.termType === 'NamedNode' && this.store?.holds(node, ns.rdf('type'), ns.vcard('WebID'), person.doc()) === true
      )
    const webId = urlNode ? this.store.any(urlNode, ns.vcard('value'), undefined, person.doc())?.value : undefined
    const fromPeopleIndex = this.peopleIndex
      ? this.store.any(person, ns.vcard('fn'), undefined, this.peopleIndex)?.value
      : undefined
    return webId || (typeof fromPeopleIndex === 'string' && /^https?:\/\//i.test(fromPeopleIndex) ? fromPeopleIndex : person.uri)
  }

  private contactInitials (label: string): string {
    const words = label.split(/\s+/).filter(Boolean)
    return (words.length > 1 ? `${words[0][0]}${words[1][0]}` : label.slice(0, 2)).toUpperCase()
  }

  private renderGroupForm () {
    return html`
      <h3 id="questionaire-contacts-group-heading">Create a group</h3>
      ${this.confirmingAddressBook ? html`
        <div class="questionaire-contacts-confirmation" role="dialog" aria-labelledby="questionaire-contacts-confirmation-heading">
          <h4 id="questionaire-contacts-confirmation-heading">Create your Questionnaire Contacts address book?</h4>
          <p>This creates a contacts address book in your Pod so this app can store your groups and WebIDs. Do you want to add it?</p>
          <div class="group-form-actions">
            <solid-ui-button variant="primary" ?disabled=${this.savingGroup} @click=${this.confirmAddressBookCreation}>
              ${this.savingGroup ? 'Creating…' : 'Yes, create address book'}
            </solid-ui-button>
            <solid-ui-button variant="secondary" ?disabled=${this.savingGroup} @click=${this.cancelAddressBookConfirmation}>Cancel</solid-ui-button>
          </div>
        </div>
      ` : html`<form class="questionaire-contacts-contact-form" @submit=${this.submitGroup}>
        <label for="questionaire-group-name">Group name</label>
        <input id="questionaire-group-name" name="name" required placeholder="e.g. English class"
          ?readonly=${this.savingGroup}>
        ${!this.book ? html`<p>Your first group also creates the Questionnaire Contacts address book in your Pod.</p>` : nothing}
        ${this.groupError ? html`<p role="alert">${this.groupError}</p>` : nothing}
        <div class="group-form-actions">
          <solid-ui-button type="submit" variant="primary" ?disabled=${this.savingGroup}>${this.savingGroup ? 'Creating…' : 'Create group'}</solid-ui-button>
          <solid-ui-button type="button" variant="secondary" ?disabled=${this.savingGroup} @click=${this.closeGroupForm}>Cancel</solid-ui-button>
        </div>
      </form>`}
    `
  }

  private renderContactWorkspace () {
    const selectedGroup = this.selectedGroup()
    const count = selectedGroup ? this.contactCounts[selectedGroup.uri] : undefined
    const groupError = selectedGroup ? this.groupLoadErrors[selectedGroup.uri] : undefined
    const groupName = selectedGroup
      ? this.groupName(selectedGroup)
      : ''
    return html`
      <div class="questionaire-contacts-workspace">
        <aside class="questionaire-contacts-groups" aria-label="Contact groups">
          <div class="questionaire-contacts-groups-heading">
            <h3>Groups</h3>
            <span>${this.groups.length}</span>
          </div>
          ${this.groups.length
            ? this.groups.map(group => html`
              <solid-ui-button type="button" variant="ghost" class=${group.uri === this.selectedGroupUri ? 'selected' : ''}
                ?disabled=${this.savingGroup}
                @click=${() => { this.selectedGroupUri = group.uri; this.addingContact = false; this.addingGroup = false }}>
                <icon-lucide-users aria-hidden="true"></icon-lucide-users>
                <span>${this.groupName(group)}</span>
                <small>${this.contactCounts[group.uri]}</small>
              </solid-ui-button>
            `)
            : html`<p>No groups yet.</p>`}
          <solid-ui-button type="button" variant="primary" class="outline" ?disabled=${this.savingGroup} @click=${this.openGroupForm}>
            <icon-lucide-plus aria-hidden="true"></icon-lucide-plus> Add group
          </solid-ui-button>
        </aside>
        <section class="questionaire-contacts-group" aria-labelledby="questionaire-contacts-group-heading">
          ${this.addingGroup ? this.renderGroupForm() : selectedGroup ? html`
            <header>
              <icon-lucide-users class="questionaire-contacts-heading-icon" aria-hidden="true"></icon-lucide-users>
              <div>
                <h3 id="questionaire-contacts-group-heading">${groupName}</h3>
                ${count === undefined ? nothing : html`<p>${count} contact${count === 1 ? '' : 's'}</p>`}
              </div>
              <solid-ui-button type="button" variant="primary" ?disabled=${count === undefined} @click=${() => { this.addingContact = true; this.requestUpdate() }}>
                <icon-lucide-users aria-hidden="true"></icon-lucide-users> Add contact
              </solid-ui-button>
            </header>
            ${groupError ? html`<p role="alert">${groupError}</p>` : count === undefined ? html`
              <p role="status">Loading contacts in this group…</p>
            ` : this.addingContact ? html`
              <form class="questionaire-contacts-contact-form" @submit=${(event: Event) => {
                event.preventDefault()
                void this.saveContact(new FormData(event.currentTarget as HTMLFormElement))
              }}>
                <input type="hidden" name="group" .value=${this.selectedGroupUri}>
                <label for="questionaire-contact-web-id">WebID URL</label>
                <input id="questionaire-contact-web-id" name="webId" type="url"
                  placeholder="https://example.org/profile/card#me" .value=${this.contactWebId}
                  @input=${(event: Event) => { this.contactWebId = (event.target as HTMLInputElement).value }}>
                <p>Paste the person’s full WebID URL, not their email address.</p>
                <div>
                  <solid-ui-button type="submit" variant="primary">Save WebID</solid-ui-button>
                  <solid-ui-button type="button" variant="secondary" @click=${() => { this.addingContact = false }}>Cancel</solid-ui-button>
                </div>
              </form>
            ` : this.selectedGroupMembers().length ? html`
              <ul class="questionaire-contacts-list" aria-label="Contacts in group">
                ${this.selectedGroupMembers().map((person, index) => {
                  const label = this.contactLabel(person)
                  return html`
                    <li class="questionaire-contacts-row questionaire-contacts-row--${index % 6}">
                      <span class="questionaire-contacts-avatar">${this.contactInitials(label)}</span>
                      <div>
                        <span class="questionaire-contacts-name">${label}</span>
                        <code>${this.contactWebIdValue(person)}</code>
                      </div>
                    </li>
                  `
                })}
              </ul>
            ` : html`
              <div class="questionaire-contacts-empty">
                <icon-lucide-users aria-hidden="true"></icon-lucide-users>
                <h4>This group is empty</h4>
                <p>Add a contact using their WebID.</p>
              </div>
            `}
          ` : html`
            <div class="questionaire-contacts-empty">
              <icon-lucide-users aria-hidden="true"></icon-lucide-users>
              <h4>Start with a group</h4>
              <p>Create a group before adding your first WebID.</p>
            </div>
          `}
          ${this.error ? html`<p class="questionaire-contacts-status" role="alert">${this.error}</p>` : nothing}
          ${this.status ? html`<p class="questionaire-contacts-status" role="status">${this.status}</p>` : nothing}
        </section>
      </div>
      <p class="questionaire-contacts-address-book-status">
        Questionnaire Contacts address book: ${this.book ? 'ready' : 'not created yet'}.
      </p>
    `
  }

  render () {
    if (this.loading) return this.renderDialog(html`
      <div class="questionaire-contacts-loading" role="status">
        <solid-ui-spinner label="Loading Questionnaire Contacts"></solid-ui-spinner>
        <p>Checking your Pod for the Questionnaire Contacts address book…</p>
      </div>
    `)
    if (this.error && !this.book) return this.renderDialog(html`<p role="alert">${this.error}</p>`)
    return this.renderDialog(this.renderContactWorkspace())
  }
}
