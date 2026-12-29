/* eslint-disable no-console */

export function log (...args: unknown[]): void {
  console.log(...args)
}

export function warn (...args: unknown[]): void {
  console.warn(...args)
}

export function error (...args: unknown[]): void {
  console.error(...args)
}

export function trace (...args: unknown[]): void {
  console.trace(...args)
}
