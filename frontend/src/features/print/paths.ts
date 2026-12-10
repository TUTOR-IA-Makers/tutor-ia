export const PRINT_PATH = '/questoes/imprimir'

/** The printable sheet of these questions, in this order. */
export function printPath(ids: readonly string[]): string {
  return `${PRINT_PATH}?ids=${ids.map(encodeURIComponent).join(',')}`
}

export function idsFromSearch(search: URLSearchParams): string[] {
  return [...new Set((search.get('ids') ?? '').split(',').filter(Boolean))]
}
