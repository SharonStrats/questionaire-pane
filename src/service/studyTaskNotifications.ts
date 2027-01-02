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
  kind?: 'study-module' | 'math-practice'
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

export interface StudyTaskAssignmentProgress {
  phase: 'granting-resource' | 'resource-granted' | 'loading-recipient' | 'checking-inbox' | 'sending-notification' | 'completed' | 'failed'
  current: number
  total: number
  resource?: NamedNode
  resourceLabel?: string
  error?: string
}

interface AssignmentOptions {
  onProgress?: (progress: StudyTaskAssignmentProgress) => void
}

const readOnly: AccessMode[] = ['Read']

function resourceDocument (resource: NamedNode): NamedNode {
  return resource.uri.endsWith('/')
    ? sym(`${resource.uri}index.ttl`)
    : resource.doc()
}

function resourceFallbackLabel (resource: NamedNode): string {
  const uri = resource.uri.endsWith('/')
    ? resource.uri.slice(0, -1)
    : resource.uri.split('#')[0]
  return decodeURIComponent(uri.split('/').filter(Boolean).pop() ?? 'study resource')
}

async function resourceTitle (store: LiveStore, resource: NamedNode): Promise<string> {
  const document = resourceDocument(resource)
  try {
    await store.fetcher?.load(document)
  } catch {
    return resourceFallbackLabel(resource)
  }
  const subject = resource.uri.includes('#') ? resource : sym(`${document.uri}#this`)
  return store.anyValue(subject, dct('title'), undefined, document) ??
    store.anyValue(subject, Namespace('http://purl.org/dc/elements/1.1/')('title'), undefined, document) ??
    resourceFallbackLabel(resource)
}

async function recipientAlreadyHasReadAccess (
  resource: NamedNode,
  recipient: NamedNode
): Promise<boolean> {
  const grants = await solidLogicSingleton.acl.findAccessGrants(resource)
  return grants.some(grant =>
    grant.agent?.includes(recipient.uri) &&
    grant.mode.includes('Read')
  )
}

async function grantAssignmentResources (
  store: LiveStore,
  recipient: NamedNode,
  resources: NamedNode[],
  onProgress?: AssignmentOptions['onProgress']
): Promise<void> {
  const aclLogic = solidLogicSingleton.acl
  const uniqueResources = resources.filter((resource, index, all) =>
    all.findIndex(candidate => candidate.doc().uri === resource.doc().uri) === index
  )
  for (const [index, resource] of uniqueResources.entries()) {
    const current = index + 1
    const label = await resourceTitle(store, resource)
    onProgress?.({ phase: 'granting-resource', current, total: uniqueResources.length, resource, resourceLabel: label })
    try {
      if (await recipientAlreadyHasReadAccess(resource, recipient)) {
        onProgress?.({ phase: 'resource-granted', current, total: uniqueResources.length, resource, resourceLabel: label })
        continue
      }
      const plan = resource.uri.endsWith('/')
        ? await aclLogic.planGrantContainerAndContents(resource.uri, { type: 'agent', iri: recipient.uri }, readOnly)
        : await aclLogic.planGrant(resource.doc(), { type: 'agent', iri: recipient.uri }, readOnly)
      await aclLogic.applyPlan(plan)
      onProgress?.({ phase: 'resource-granted', current, total: uniqueResources.length, resource, resourceLabel: label })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to grant access.'
      onProgress?.({ phase: 'failed', current, total: uniqueResources.length, resource, resourceLabel: label, error: message })
      throw new Error(`Unable to grant access to resource ${current} of ${uniqueResources.length}: ${message}`)
    }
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
  assignment: Assignment,
  options: AssignmentOptions = {}
): Promise<void> {
  if (!store.fetcher) throw new Error('No Solid fetcher is available to send study task assignments.')
  const recipients = [...new Map(
    (await recipientsFor(store, recipient, isGroup))
      .filter(item => item.uri !== sender.uri)
      .map(item => [item.uri, item])
  ).values()]
  const resources = [assignment.resource, ...(assignment.resources ?? [])]
    .filter((resource): resource is NamedNode => resource !== undefined)
  const failures: string[] = []
  for (const person of recipients) {
    let resourceGrantStarted = false
    let resourcesGranted = false
    let notificationAttempted = false
    try {
      const inboxPredicate = ldp('inbox')
      let inbox = store.any(person, inboxPredicate)
      if (inbox?.termType !== 'NamedNode') {
        options.onProgress?.({
          phase: 'loading-recipient',
          current: resources.length,
          total: resources.length,
          resource: resources[resources.length - 1]
        })
        await store.fetcher.load(person.doc())
        inbox = store.any(person, inboxPredicate)
      }
      if (inbox?.termType !== 'NamedNode') throw new Error('The recipient does not advertise an inbox.')
      options.onProgress?.({
        phase: 'checking-inbox',
        current: 0,
        total: resources.length,
        resource: resources[resources.length - 1]
      })
      if (resources.length) {
        resourceGrantStarted = true
        await grantAssignmentResources(store, person, resources, options.onProgress)
        resourcesGranted = true
      }
      options.onProgress?.({
        phase: 'sending-notification',
        current: resources.length,
        total: resources.length,
        resource: resources[resources.length - 1]
      })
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
      notificationAttempted = true
      const response = await store.fetcher.webOperation('POST', inbox.value, {
        data: turtle,
        contentType: 'text/turtle'
      })
      if (!response.ok) throw new Error(`Inbox notification failed: HTTP ${response.status}`)
      options.onProgress?.({
        phase: 'completed',
        current: resources.length,
        total: resources.length,
        resource: resources[resources.length - 1]
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Inbox notification failed.'
      failures.push(notificationAttempted
        ? `${person.uri}: The recipient's inbox rejected the task notification. ${
          resourcesGranted
            ? 'Study resource access was already confirmed.'
            : resourceGrantStarted
              ? 'Resource access may be incomplete.'
              : 'No study resources were granted.'
        }`
        : /\/inbox(?:\/|>)/i.test(message)
        ? `${person.uri}: The recipient's inbox did not respond. ${
          resourcesGranted
            ? 'Access may have been granted, but the task notification was not sent.'
            : resourceGrantStarted
              ? 'Resource access may be incomplete, and the task notification was not sent.'
              : 'No study resources were granted.'
        }`
        : `${person.uri}: ${message}`)
    }
  }
  if (failures.length) throw new Error(`The task could not be sent to everyone. ${failures.join(' ')}`)
}

export async function loadStudyTaskAssignments (
  store: LiveStore,
  recipient: NamedNode,
  options: { onWarning?: (warning: string) => void } = {}
): Promise<StudyTaskAssignment[]> {
  if (!store.fetcher) throw new Error('No Solid fetcher is available to read study task notifications.')
  const loadDocument = async (document: NamedNode): Promise<void> => {
    let timeout: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        store.fetcher!.load(document),
        new Promise<void>((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Fetcher request timed out.')), 8_000)
        })
      ])
    } finally {
      if (timeout) clearTimeout(timeout)
    }
  }
  await store.fetcher.load(recipient.doc())
  const inbox = store.any(recipient, ldp('inbox'))
  if (inbox?.termType !== 'NamedNode') return []
  const inboxNode = sym(inbox.value)
  await store.fetcher.load(inboxNode.doc())
  const documents = store.each(inboxNode, ldp('contains')).filter((item): item is NamedNode => item.termType === 'NamedNode')
  const loadNotifications = async (document: NamedNode): Promise<StudyTaskAssignment[]> => {
    try {
      await loadDocument(document.doc())
    } catch (error) {
      options.onWarning?.(`Unable to load a study task notification. ${error instanceof Error ? error.message : 'Fetcher request failed.'}`)
      return []
    }
    const documentNotifications: StudyTaskAssignment[] = []
    const subjects = store.each(undefined, rdf('type'), quiz('StudyTaskAssignment'), document.doc())
      .filter((item): item is NamedNode => item.termType === 'NamedNode')
    for (const subject of subjects) {
      const relation = store.any(subject, dct('relation'), undefined, document.doc())
      const resource = relation?.termType === 'NamedNode' ? sym(relation.value) : undefined
      let kind: StudyTaskAssignment['kind']
      if (resource) {
        try {
          await loadDocument(resource.doc())
          const resourceRoot = sym(`${resource.doc().uri}#this`)
          if (store.holds(resourceRoot, rdf('type'), quiz('StudyModule'), resource.doc()) ||
              store.holds(resource, rdf('type'), quiz('StudyModule'), resource.doc())) {
            kind = 'study-module'
          } else if (store.holds(resourceRoot, rdf('type'), quiz('MathPracticeAssignment'), resource.doc()) ||
              store.holds(resource, rdf('type'), quiz('MathPracticeAssignment'), resource.doc())) {
            kind = 'math-practice'
          }
        } catch (error) {
          options.onWarning?.(`Unable to inspect the study task resource. ${error instanceof Error ? error.message : 'Fetcher request failed.'}`)
        }
      }
      documentNotifications.push({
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
    return documentNotifications
  }
  const notifications: StudyTaskAssignment[] = []
  for (let index = 0; index < documents.length; index += 6) {
    const batch = documents.slice(index, index + 6)
    notifications.push(...(await Promise.all(batch.map(loadNotifications))).flat())
  }
  return notifications.sort((left, right) => right.created.localeCompare(left.created))
}
