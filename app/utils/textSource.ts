export function websiteHref(locator: string) {
  if (locator.startsWith('http://') || locator.startsWith('https://')) {
    return locator
  }
  return ''
}

export function pdfPageNumber(locator: string) {
  const match = locator.match(/#page=(\d+)/)
  return match ? match[1] : ''
}

export function pdfSourceLabel(documentLabel: string, locator: string) {
  const label = documentLabel.trim()
  const page = pdfPageNumber(locator)
  if (label && page) {
    return `${label} p${page}`
  }
  if (label) {
    return label
  }
  return page ? `p${page}` : locator
}
