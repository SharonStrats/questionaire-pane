import rules from '../data/learningPoints.json'

interface LearningPointsRule {
  readonly maximumPercentage: number
  readonly points: number
}

const pointRules = rules as readonly LearningPointsRule[]

export function pointsForPercentage (percentage: number): number {
  if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
    throw new Error('Learning percentage must be between 0 and 100.')
  }
  const rule = pointRules.find(candidate => percentage <= candidate.maximumPercentage)
  if (!rule) throw new Error(`No learning points rule matches ${percentage}%.`)
  return rule.points
}
