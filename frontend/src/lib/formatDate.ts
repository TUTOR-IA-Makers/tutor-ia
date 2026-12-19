const SHORT_DATE = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' })

/** "24/11/2026", in the reader's own time zone. */
export function formatDate(iso: string): string {
  return SHORT_DATE.format(new Date(iso))
}
