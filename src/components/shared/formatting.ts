import { html, type TemplateResult } from 'lit'

export type TextFormat = 'bold' | 'italic' | 'bullet' | 'subscript' | 'superscript'

const markers: Partial<Record<TextFormat, [string, string]>> = {
  bold: ['**', '**'],
  italic: ['*', '*'],
  subscript: ['[[sub:', ']]'],
  superscript: ['[[sup:', ']]']
}

function renderTextWithLineBreaks (value: string): TemplateResult[] {
  return value.split('\n').map((line, index) => (
    index === 0 ? html`${line}` : html`<br>${line}`
  ))
}

export function applyTextFormat (value: string, start: number, end: number, format: TextFormat) {
  if (start === end) return { value, start, end }
  if (format === 'bullet') {
    const lineStart = value.lastIndexOf('\n', start - 1) + 1
    const lineEnd = value.indexOf('\n', end)
    const selectedEnd = lineEnd === -1 ? value.length : lineEnd
    const lines = value.slice(lineStart, selectedEnd).split('\n')
    const isBulleted = lines.every(line => line.startsWith('- '))
    const replacement = lines.map(line => isBulleted ? line.slice(2) : `- ${line}`).join('\n')
    const offset = isBulleted ? -2 : 2
    return {
      value: value.slice(0, lineStart) + replacement + value.slice(selectedEnd),
      start: Math.max(lineStart, start + offset),
      end: end + offset * lines.length
    }
  }
  const [open, close] = markers[format]!
  const selected = value.slice(start, end)
  if (value.slice(Math.max(0, start - open.length), start) === open &&
      value.slice(end, end + close.length) === close) {
    return {
      value: value.slice(0, start - open.length) + selected + value.slice(end + close.length),
      start: start - open.length,
      end: end - open.length
    }
  }
  return {
    value: value.slice(0, start) + open + selected + close + value.slice(end),
    start: start + open.length,
    end: end + open.length
  }
}

export function renderFormattedText (value: string): TemplateResult[] {
  const result: TemplateResult[] = []
  const pattern = /\[\[(sub|sup):(.*?)\]\]|(\*\*|(?<!\*)\*)(.+?)(?<!\*)\3/gs
  let cursor = 0
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0
    if (index > cursor) result.push(...renderTextWithLineBreaks(value.slice(cursor, index).replace(/^- /gm, '')))
    const content = match[2] ?? match[4] ?? ''
    if (match[1]) result.push(match[1] === 'sub' ? html`<sub>${content}</sub>` : html`<sup>${content}</sup>`)
    else if (match[3] === '**') result.push(html`<strong>${content}</strong>`)
    else result.push(html`<em>${content}</em>`)
    cursor = index + match[0].length
  }
  if (cursor < value.length) result.push(...renderTextWithLineBreaks(value.slice(cursor).replace(/^- /gm, '')))
  return result
}
