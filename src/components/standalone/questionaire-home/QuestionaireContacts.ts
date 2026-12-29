import { html, nothing, type TemplateResult } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, DialogComponent } from 'solid-ui'
import { sym, st, literal, type LiveStore, type NamedNode } from 'rdflib'
import { ns } from 'solid-ui'
import styles from './QuestionaireContacts.styles.css'

import 'solid-ui/components/button'
import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/dialog-content'
import '~icons/lucide/users'
import '~icons/lucide/plus'
import '~icons/lucide/x'
import { userFacingError } from '../../../utils/errorHandling'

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
  private groups: NamedNode[] = []
  @state() private accessor selectedGroupUri = ''
  @state() private accessor addingContact = false
  @state() private accessor contactWebId = ''
  @state() private accessor addingGroup = false
  @state() private accessor savingGroup = false
  @state() private accessor groupError = ''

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
      const failure = error && typeof error === 'object'
        ? error as { status?: number, response?: { status?: number } }
        : undefined
      const missing = failure?.status === 404 ||
        failure?.response?.status === 404 ||
        /404|not found/i.test(message) ||
        message === `Fetcher: <${book.doc().uri}>`
      if (!missing) {
        this.error = userFacingError(error, 'Unable to load the Questionnaire Contacts address book.', 'Unable to load the Questionnaire Contacts address book.')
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
    if (!this.groups.some(group => group.uri === this.selectedGroupUri)) {
      this.selectedGroupUri = this.groups[0]?.uri ?? ''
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
    await store.fetcher.load(index, { force: true })
    this.book = sym(`${index}#this`)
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
          <solid-ui-button variant="secondary" aria-label="Close contacts" @click=${() => this.close()}>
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
    this.selectedGroupUri = group.uri
    this.status = `Group created: ${name}. You can now add a WebID.`
    this.requestUpdate()
  }

  private async saveContact (formData: FormData): Promise<void> {
    if (!this.store || !this.book || !this.groups.length) return
    const webId = formData.get('webId')?.toString().trim()
    const groupUri = formData.get('group')?.toString()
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
    this.status = 'Contact added.'
    this.contactWebId = ''
    this.addingContact = false
    this.requestUpdate()
  }

  private selectedGroup (): NamedNode | undefined {
    return this.groups.find(group => group.uri === this.selectedGroupUri)
  }

  private renderGroupForm () {
    return html`
      <h3 id="questionaire-contacts-group-heading">Create a group</h3>
      <form class="questionaire-contacts-contact-form" @submit=${this.submitGroup}>
        <label for="questionaire-group-name">Group name</label>
        <input id="questionaire-group-name" name="name" required placeholder="e.g. English class"
          ?readonly=${this.savingGroup}>
        ${!this.book ? html`<p>Your first group also creates the Questionnaire Contacts address book in your Pod.</p>` : nothing}
        ${this.groupError ? html`<p role="alert">${this.groupError}</p>` : nothing}
        <div class="group-form-actions">
          <button type="submit" class="primary" ?disabled=${this.savingGroup}>${this.savingGroup ? 'Creating…' : 'Create group'}</button>
          <button type="button" ?disabled=${this.savingGroup} @click=${this.closeGroupForm}>Cancel</button>
        </div>
      </form>
    `
  }

  private renderContactWorkspace () {
    const selectedGroup = this.selectedGroup()
    const groupName = selectedGroup
      ? this.store?.any(selectedGroup, ns.vcard('fn'), undefined, selectedGroup.doc())?.value ?? selectedGroup.uri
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
              <button type="button" class=${group.uri === this.selectedGroupUri ? 'selected' : ''}
                ?disabled=${this.savingGroup}
                @click=${() => { this.selectedGroupUri = group.uri; this.addingContact = false; this.addingGroup = false }}>
                <icon-lucide-users aria-hidden="true"></icon-lucide-users>
                <span>${this.store?.any(group, ns.vcard('fn'), undefined, group.doc())?.value ?? group.uri}</span>
                <small>0</small>
              </button>
            `)
            : html`<p>No groups yet.</p>`}
          <button type="button" class="outline" ?disabled=${this.savingGroup} @click=${this.openGroupForm}>
            <icon-lucide-plus aria-hidden="true"></icon-lucide-plus> Add group
          </button>
        </aside>
        <section class="questionaire-contacts-group" aria-labelledby="questionaire-contacts-group-heading">
          ${this.addingGroup ? this.renderGroupForm() : selectedGroup ? html`
            <header>
              <icon-lucide-users class="questionaire-contacts-heading-icon" aria-hidden="true"></icon-lucide-users>
              <div>
                <h3 id="questionaire-contacts-group-heading">${groupName}</h3>
                <p>0 contacts</p>
              </div>
              <button type="button" class="primary" @click=${() => { this.addingContact = true; this.requestUpdate() }}>
                <icon-lucide-users aria-hidden="true"></icon-lucide-users> Add contact
              </button>
            </header>
            ${this.addingContact ? html`
              <form class="questionaire-contacts-contact-form" @submit=${(event: Event) => {
                event.preventDefault()
                void this.saveContact(new FormData(event.currentTarget as HTMLFormElement))
              }}>
                <label for="questionaire-contact-web-id">WebID URL</label>
                <input id="questionaire-contact-web-id" name="webId" type="url"
                  placeholder="https://example.org/profile/card#me" .value=${this.contactWebId}
                  @input=${(event: Event) => { this.contactWebId = (event.target as HTMLInputElement).value }}>
                <p>Paste the person’s full WebID URL, not their email address.</p>
                <div>
                  <button type="submit" class="primary">Save WebID</button>
                  <button type="button" @click=${() => { this.addingContact = false }}>Cancel</button>
                </div>
              </form>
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
          ${this.status ? html`<p class="questionaire-contacts-status" role="status">${this.status}</p>` : nothing}
        </section>
      </div>
      <div class="questionaire-contacts-footer">
        <p>Contacts are stored in your Pod.</p>
        <button type="button" @click=${() => this.close()}>Done</button>
      </div>
    `
  }

  render () {
    if (this.loading) return this.renderDialog(html`<p role="status">Loading Questionnaire Contacts…</p>`)
    if (this.error) return this.renderDialog(html`<p role="alert">${this.error}</p>`)
    return this.renderDialog(this.renderContactWorkspace())
  }
}
