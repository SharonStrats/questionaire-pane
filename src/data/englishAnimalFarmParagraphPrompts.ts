export type AnimalFarmParagraphGroup =
  | 'Understanding the theme'
  | 'Character analysis'
  | 'Language and literary techniques'
  | 'More challenging'
  | 'Level 3 – Develop an argument'

export interface AnimalFarmParagraphPrompt {
  id: string
  category: 'Animal Farm'
  theme: string
  group: AnimalFarmParagraphGroup
  title: string
  prompt: string
  suggestedWordRange: string
  suggestedMinutes: string
  requiresSourceText: false
}

const failureOfIntellect = 'Failure of intellect'

const prompt = (
  group: AnimalFarmParagraphGroup,
  number: number,
  text: string
): AnimalFarmParagraphPrompt => ({
  id: `animal-farm-failure-of-intellect-${group.toLowerCase().replace(/\s+/g, '-')}-${number}`,
  category: 'Animal Farm',
  theme: failureOfIntellect,
  group,
  title: text,
  prompt: text,
  suggestedWordRange: '100–180 words',
  suggestedMinutes: '10–20 minutes',
  requiresSourceText: false
})

// Kept in sync with mydocs/animalfarmquestions.md (theme = failure of intellect).
export const animalFarmParagraphPrompts: AnimalFarmParagraphPrompt[] = [
  prompt('Understanding the theme', 1, 'How does Orwell show that a lack of education makes the animals vulnerable to manipulation?'),
  prompt('Understanding the theme', 2, 'Explain how the animals\' inability to think critically contributes to the failure of the rebellion.'),
  prompt('Understanding the theme', 3, 'How does Orwell demonstrate that ignorance can be more dangerous than physical weakness?'),
  prompt('Understanding the theme', 4, 'Why is the ability to question authority important in maintaining freedom, according to Orwell?'),
  prompt('Character analysis', 1, 'How does Boxer represent the dangers of blind loyalty and unquestioning obedience?'),
  prompt('Character analysis', 2, 'How do the sheep demonstrate the power of repetition and propaganda in controlling people\'s thinking?'),
  prompt('Character analysis', 3, 'How does Benjamin\'s behaviour suggest that knowledge alone is not enough to create change?'),
  prompt('Character analysis', 4, 'How do the pigs use their superior intelligence and literacy to take advantage of the other animals?'),
  prompt('Character analysis', 5, 'How does the contrast between Boxer and the pigs highlight the dangers of intellectual inequality?'),
  prompt('Character analysis', 6, 'How does the quotation “Napoleon is always right” reveal Boxer\'s failure to think independently?'),
  prompt('Character analysis', 7, 'How does Boxer\'s response to problems make him vulnerable to exploitation?'),
  prompt('Language and literary techniques', 1, 'How does Orwell use slogans to demonstrate the suppression of independent thought?'),
  prompt('Language and literary techniques', 2, 'How does the changing of the Seven Commandments illustrate the manipulation of truth?'),
  prompt('Language and literary techniques', 3, 'How does Orwell use irony to expose the consequences of the animals\' ignorance?'),
  prompt('Language and literary techniques', 4, 'Explain how Squealer\'s use of language prevents the animals from questioning Napoleon\'s leadership.'),
  prompt('Language and literary techniques', 5, 'How does Orwell demonstrate the power of propaganda through Squealer\'s claim that “He could turn black into white”?'),
  prompt('Language and literary techniques', 6, 'How does the sheep\'s slogan “Four legs good, two legs bad” demonstrate the dangers of oversimplified thinking?'),
  prompt('Language and literary techniques', 7, 'How does the quotation “All animals are equal, but some animals are more equal than others” reveal the consequences of the animals\' failure to question authority?'),
  prompt('More challenging', 1, 'Is Boxer partly responsible for his own exploitation because he refuses to question authority? Explain.'),
  prompt('More challenging', 2, 'Why might Orwell suggest that remaining silent in the face of injustice is just as dangerous as being ignorant?'),
  prompt('More challenging', 3, 'How does Orwell demonstrate that education can be used either to empower or exploit others?'),
  prompt('More challenging', 4, 'To what extent does the failure of Animal Farm result from the animals\' inability to recognise that they are being manipulated?'),
  prompt('Level 3 – Develop an argument', 11, 'To what extent is the failure of the revolution caused by the animals\' lack of education?'),
  prompt('Level 3 – Develop an argument', 12, 'Is Squealer more powerful because of his intelligence or because the other animals lack critical thinking skills?'),
  prompt('Level 3 – Develop an argument', 13, 'How does Orwell demonstrate that a society cannot remain free when its citizens stop questioning those in power?'),
  prompt('Level 3 – Develop an argument', 14, 'Is Boxer a victim of his own loyalty, or is Napoleon primarily responsible for his exploitation?'),
  prompt('Level 3 – Develop an argument', 15, 'Does Orwell suggest that ignorance is more dangerous than dishonesty? Explain your position using examples from the novel.')
]

// The "strong paragraph" expectations from mydocs/animalfarmquestions.md, sent to
// the AI as part of the rubric for Animal Farm paragraph feedback.
export const animalFarmParagraphStructureCriterion =
  'Paragraph structure (Point, Evidence, Explanation, Analysis, Link): ' +
  'Point – makes a clear argument answering the question; ' +
  'Evidence – includes a relevant quotation or specific example from the novel; ' +
  'Explanation – explains how the evidence demonstrates the theme; ' +
  'Analysis – discusses Orwell\'s language, characterisation or literary technique; ' +
  'Link – connects back to Orwell\'s wider message'
