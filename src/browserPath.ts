export function extname (path: string): string {
  const lastSegment = path.slice(path.lastIndexOf('/') + 1)
  const extensionIndex = lastSegment.lastIndexOf('.')
  return extensionIndex > 0 ? lastSegment.slice(extensionIndex) : ''
}
