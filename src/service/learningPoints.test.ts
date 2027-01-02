import { describe, expect, it } from 'vitest'
import { pointsForPercentage } from './learningPoints'

describe('pointsForPercentage', () => {
  it.each([
    [0, 1],
    [50, 1],
    [50.01, 2],
    [60, 2],
    [60.01, 3],
    [70, 3],
    [70.01, 4],
    [80, 4],
    [80.01, 5],
    [90, 5],
    [90.01, 10],
    [100, 10]
  ])('awards %i points at %i%%', (percentage, points) => {
    expect(pointsForPercentage(percentage)).toBe(points)
  })

  it('rejects percentages outside the valid range', () => {
    expect(() => pointsForPercentage(-1)).toThrow()
    expect(() => pointsForPercentage(101)).toThrow()
  })
})
