import { html, nothing } from 'lit'
import type { QuizWorksheet, WorksheetQuestion } from '../../../standalone/quizWorksheet'
import { renderFormattedText } from '../../shared/formatting'

function writingLines (count: number) {
  return html`<div class="worksheet-lines" aria-hidden="true">
    ${Array.from({ length: count }, () => html`<span></span>`)}
  </div>`
}

function options (choices: string[], marker: 'circle' | 'box', stacked = false) {
  return html`<ul class=${stacked ? 'worksheet-options worksheet-stacked' : 'worksheet-options'} role="list">
    ${choices.map(choice => html`
      <li><span class=${`worksheet-${marker}`} aria-hidden="true"></span><span>${renderFormattedText(choice)}</span></li>
    `)}
  </ul>`
}

function fillBlanks ({ prompt, responseKinds }: WorksheetQuestion) {
  const parts = prompt.split(/(\[_{2,}\]|_{3,})/)
  if (parts.length === 1) parts.push('[____]', '')
  return parts.map((part, index) => {
    if (index % 2 === 0) return renderFormattedText(part)
    return responseKinds[(index - 1) / 2] === 'long-text'
      ? writingLines(5)
      : html`<span class="worksheet-blank" role="img" aria-label="Blank"></span>`
  })
}

function questionImage (image: string | undefined, diagram: boolean) {
  if (!image) return nothing
  return html`<img class="worksheet-image" src=${image} alt=${diagram ? 'Diagram to draw on and label' : 'Image for this question'} />`
}

function renderQuestion (question: WorksheetQuestion) {
  const { type, prompt, choices, items, image } = question
  const directions: Record<NonNullable<WorksheetQuestion['type']>, string> = {
    'multiple-choice': 'Circle one answer.',
    selection: 'Tick all the correct answers.',
    'true-false': 'Circle True or False.',
    'short-answer': 'Write your answer on the lines below.',
    'fill-in-the-blank': 'Complete the blank spaces.',
    match: 'Write the matching letter beside each item. Use each letter once.',
    classification: 'Write the correct category beside each statement.',
    ordering: `Write 1 to ${items.length} in the boxes to put the items in order.`,
    confidence: 'Circle a rating.',
    'diagram-drawing': image ? 'Draw on and label the diagram.' : 'Draw and label your answer.',
    custom: 'Write your answer below.'
  }
  const direction = type ? directions[type] : directions.custom
  const text = html`<p>${renderFormattedText(prompt)}</p>${type === 'diagram-drawing' ? nothing : questionImage(image, false)}`
  let response
  if (type === 'fill-in-the-blank') {
    response = html`<div>${fillBlanks(question)}</div>${questionImage(image, false)}`
  } else if (type === 'match') {
    response = html`${text}<div class="worksheet-match">
      <ul role="list">${items.map(item => html`<li><span class="worksheet-blank" aria-hidden="true"></span> ${renderFormattedText(item)}</li>`)}</ul>
      <ol type="A">${choices.map(choice => html`<li>${renderFormattedText(choice)}</li>`)}</ol>
    </div>`
  } else if (type === 'classification') {
    response = html`${text}<p>Categories: ${choices.map((choice, index) =>
      html`${index ? ', ' : nothing}${renderFormattedText(choice)}`)}</p>
      <ul role="list" class="worksheet-classification">${items.map(item =>
        html`<li><span class="worksheet-blank" aria-hidden="true"></span> ${renderFormattedText(item)}</li>`)}</ul>`
  } else if (type === 'diagram-drawing') {
    response = image
      ? html`${text}<div class="worksheet-drawing worksheet-diagram">${questionImage(image, true)}</div>`
      : html`${text}<div class="worksheet-drawing" role="img" aria-label="Space for your drawing"></div>`
  } else if (type === 'ordering') {
    response = html`${text}${options(items, 'box', true)}`
  } else if (choices.length) {
    response = html`${text}${options(choices, type === 'selection' ? 'box' : 'circle')}`
  } else {
    response = html`${text}${writingLines(5)}`
  }
  return html`<li class="worksheet-question"><p><strong>${direction}</strong></p>${response}</li>`
}

export function renderQuizWorksheet (title: string, worksheet: QuizWorksheet, includeAnswerKey: boolean) {
  return html`<article class="worksheet" data-answer-key=${String(includeAnswerKey)}>
    <header>
      <p class="worksheet-kicker">Solid Learn &middot; Practice worksheet</p>
      <h2>${renderFormattedText(title)}</h2>
      <p class="worksheet-student"><span>Name: <span class="worksheet-blank"></span></span>
        <span>Date: <span class="worksheet-blank"></span></span></p>
    </header>
    <p>Read each question and mark or write your answer on the page.</p>
    ${worksheet.instructions ? html`<p>${renderFormattedText(worksheet.instructions)}</p>` : nothing}
    <ol class="worksheet-questions">${worksheet.questions.map(renderQuestion)}</ol>
    ${includeAnswerKey ? html`
      <section class="worksheet-answer-key">
        <p class="worksheet-kicker">Solid Learn &middot; ${title}</p>
        <h2>Answer key</h2>
        <ol>${worksheet.questions.map(question => html`<li>${question.answers.length
          ? html`<ul role="list">${question.answers.map(answer => html`<li>${renderFormattedText(answer)}</li>`)}</ul>`
          : 'No fixed answer'}</li>`)}</ol>
      </section>` : nothing}
  </article>`
}
