const defaultDevelopmentSidecarEndpoint = 'http://127.0.0.1:5000'

export function getDevelopmentSidecarEndpoint (options: {
  dev: boolean
  configuredEndpoint?: string
}): string | undefined {
  if (!options.dev) {
    return undefined
  }
  return options.configuredEndpoint?.trim() || defaultDevelopmentSidecarEndpoint
}

export function getAppServicesEndpoint (options: {
  dev: boolean
  appServicesEndpoint?: string
  legacySidecarEndpoint?: string
  localDevelopment?: boolean
}): string | undefined {
  const configuredEndpoint = options.appServicesEndpoint?.trim() || options.legacySidecarEndpoint?.trim()
  return configuredEndpoint || (options.dev || options.localDevelopment ? defaultDevelopmentSidecarEndpoint : undefined)
}
