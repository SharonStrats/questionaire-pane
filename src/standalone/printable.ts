import type { LiveStore, NamedNode } from 'rdflib'
import { showDialog } from 'solid-ui'
import QuestionairePrintDialog from '../components/standalone/questionaire-print/QuestionairePrintDialog'
import { loadQuizWorksheet } from './quizWorksheet'

type PrintableResourceKind = 'quiz' | 'document'

export function printContent (title: string, content: string, eyebrow = 'Solid Learn'): QuestionairePrintDialog {
  return showDialog<QuestionairePrintDialog>(QuestionairePrintDialog, {
    props: { heading: title, content, eyebrow }
  })
}

export async function loadPrintableText (store: LiveStore, resource: NamedNode): Promise<string> {
  if (!store.fetcher) throw new Error('Unable to load this resource: no Pod fetcher.')
  const response = await store.fetcher.webOperation('GET', resource.uri, {
    headers: { Accept: 'text/markdown, text/plain, text/turtle;q=0.8, */*;q=0.5' }
  })
  if (!response.ok) throw new Error(`Unable to load this resource for printing (${response.status}).`)
  return response.responseText ?? ''
}

export function printResource (
  store: LiveStore,
  resource: NamedNode,
  title: string,
  kind: PrintableResourceKind = 'document'
): QuestionairePrintDialog {
  if (kind === 'quiz') {
    return showDialog(QuestionairePrintDialog, {
      props: { heading: title, loadWorksheet: () => loadQuizWorksheet(store, resource) }
    })
  }
  const markdown = /\.(md|markdown)$/i.test(resource.uri) || /\.(md|markdown)$/i.test(title)
  return showDialog<QuestionairePrintDialog>(QuestionairePrintDialog, {
    props: {
      heading: title.replace(/\.(md|markdown)$/i, ''),
      format: markdown ? 'markdown' : 'text',
      loadContent: () => loadPrintableText(store, resource)
    }
  })
}
