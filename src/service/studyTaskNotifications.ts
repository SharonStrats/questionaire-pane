import { graph, literal, Namespace, serialize, sym, type LiveStore, type NamedNode } from 'rdflib'
import { createNotificationId, isInboxNotificationRead } from './inboxNotifications'
import { solidLogicSingleton, type AccessMode } from 'solid-logic'

const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')
const dct = Namespace('http://purl.org/dc/terms/')
const ldp = Namespace('http://www.w3.org/ns/ldp#')
const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')
const vcard = Namespace('http://www.w3.org/2006/vcard/ns#')
const wf = Namespace('http://www.w3.org/2005/01/wf/flow#')
const xsd = Namespace('http://www.w3.org/2001/XMLSchema#')

export interface StudyTaskAssignment {
  uri: string
  title: string
  kind?: 'study-module'
  subject?: string
  date: string
  resource?: NamedNode
  sender: string
  created: string
  notificationId: string
  read: boolean
}

type Assignment = Pick<StudyTaskAssignment, 'title' | 'subject' | 'date' | 'resource'> & {
  resources?: NamedNode[]
}

const readOnly: AccessMode[] = ['Read']

async function grantAssignmentResources (
  store: LiveStore,
  recipient: NamedNode,
  resources: NamedNode[]
): Promise<void> {
  const aclLogic = solidLogicSingleton.acl
  const uniqueResources = resources.filter((resource, index, all) =>
    all.findIndex(candidate => candidate.doc().uri === resource.doc().uri) === index
  )
  for (const resource of uniqueResources) {
    const containerUri = resource.doc().uri.replace(/[^/]+$/, '')
    const plan = containerUri !== resource.doc().uri
      ? await aclLogic.planGrantContainerAndContents(containerUri, { type: 'agent', iri: recipient.uri }, readOnly)
      : await aclLogic.planGrant(resource.doc(), { type: 'agent', iri: recipient.uri }, readOnly)
    await aclLogic.applyPlan(plan)
  }
}

async function recipientsFor (store: LiveStore, recipient: NamedNode, isGroup: boolean): Promise<NamedNode[]> {
  if (!isGroup) return [recipient]
  await store.fetcher?.load(recipient.doc())
  return (store.each(recipient, vcard('hasMember'), undefined, recipient.doc()) as NamedNode[])
    .filter(member => member.termType === 'NamedNode')
}

export async function sendStudyTaskAssignment (
  store: LiveStore,
  sender: NamedNode,
  recipient: NamedNode,
  isGroup: boolean,
  assignment: Assignment
): Promise<void> {
  if (!store.fetcher) throw new Error('No Solid fetcher is available to send study task assignments.')
  const recipients = (await recipientsFor(store, recipient, isGroup)).filter(item => item.uri !== sender.uri)
  const resources = [assignment.resource, ...(assignment.resources ?? [])]
    .filter((resource): resource is NamedNode => resource !== undefined)
  const failures: string[] = []
  for (const person of recipients) {
    try {
      if (resources.length) {
        await grantAssignmentResources(store, person, resources)
      }
      await store.fetcher.load(person.doc())
      const inbox = store.any(person, ldp('inbox'))
      if (inbox?.termType !== 'NamedNode') throw new Error('The recipient does not advertise an inbox.')
      const inboxDocument = sym(inbox.value)
      const notification = sym(`${inboxDocument.uri}#study-task-${createNotificationId()}`)
      const data = graph()
      data.add(notification, rdf('type'), quiz('StudyTaskAssignment'), inboxDocument)
      data.add(notification, dct('title'), literal(assignment.title), inboxDocument)
      data.add(notification, wf('dateDue'), literal(assignment.date), inboxDocument)
      data.add(notification, dct('creator'), sender, inboxDocument)
      data.add(notification, dct('created'), literal(new Date().toISOString()), inboxDocument)
      data.add(notification, quiz('notificationId'), literal(createNotificationId()), inboxDocument)
      data.add(notification, quiz('notificationVersion'), literal('1', xsd('integer')), inboxDocument)
      data.add(notification, quiz('read'), literal('false', xsd('boolean')), inboxDocument)
      if (assignment.subject) data.add(notification, dct('subject'), literal(assignment.subject), inboxDocument)
      if (assignment.resource) data.add(notification, dct('relation'), assignment.resource, inboxDocument)
      const turtle = serialize(inboxDocument, data, inboxDocument.uri, 'text/turtle')
      if (typeof turtle !== 'string') throw new Error('Unable to serialize the study task notification.')
      const response = await store.fetcher.webOperation('POST', inbox.value, {
        data: turtle,
        contentType: 'text/turtle'
      })
      if (!response.ok) throw new Error(`Inbox notification failed: HTTP ${response.status}`)
    } catch (error) {
      failures.push(`${person.uri}: ${error instanceof Error ? error.message : 'Inbox notification failed.'}`)
    }
  }
  if (failures.length) throw new Error(`The task could not be sent to everyone. ${failures.join(' ')}`)
}

export async function loadStudyTaskAssignments (
  store: LiveStore,
  recipient: NamedNode
): Promise<StudyTaskAssignment[]> {
  if (!store.fetcher) throw new Error('No Solid fetcher is available to read study task notifications.')
  await store.fetcher.load(recipient.doc())
  const inbox = store.any(recipient, ldp('inbox'))
  if (inbox?.termType !== 'NamedNode') return []
  const inboxNode = sym(inbox.value)
  await store.fetcher.load(inboxNode.doc())
  const documents = store.each(inboxNode, ldp('contains')).filter((item): item is NamedNode => item.termType === 'NamedNode')
  const notifications: StudyTaskAssignment[] = []
  for (const document of documents) {
    await store.fetcher.load(document.doc())
    const subjects = store.each(undefined, rdf('type'), quiz('StudyTaskAssignment'), document.doc())
      .filter((item): item is NamedNode => item.termType === 'NamedNode')
    for (const subject of subjects) {
      const relation = store.any(subject, dct('relation'), undefined, document.doc())
      const resource = relation?.termType === 'NamedNode' ? sym(relation.value) : undefined
      let kind: StudyTaskAssignment['kind']
      if (resource) {
        await store.fetcher.load(resource.doc())
        const resourceRoot = sym(`${resource.doc().uri}#this`)
        if (store.holds(resourceRoot, rdf('type'), quiz('StudyModule'), resource.doc()) ||
            store.holds(resource, rdf('type'), quiz('StudyModule'), resource.doc())) {
          kind = 'study-module'
        }
      }
      notifications.push({
        uri: subject.uri,
        title: store.anyValue(subject, dct('title'), undefined, document.doc()) || 'Study task',
        kind,
        subject: store.anyValue(subject, dct('subject'), undefined, document.doc()) || undefined,
        date: store.anyValue(subject, wf('dateDue'), undefined, document.doc()) || '',
        resource,
        sender: store.anyValue(subject, dct('creator'), undefined, document.doc()) || '',
        created: store.anyValue(subject, dct('created'), undefined, document.doc()) || '',
        notificationId: store.anyValue(subject, quiz('notificationId'), undefined, document.doc()) || subject.uri,
        read: isInboxNotificationRead(store, subject)
      })
    }
  }
  return notifications.sort((left, right) => right.created.localeCompare(left.created))
}
