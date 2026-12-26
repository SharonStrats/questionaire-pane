import type { NamedNode } from 'rdflib'

export type StudyPlannerTask = {
  id: string
  text: string
  completed: boolean
  subject?: string
  reminderTime?: string
  resource?: NamedNode
}

export type StudyPlannerDay = {
  date: string
  tasks: StudyPlannerTask[]
}
