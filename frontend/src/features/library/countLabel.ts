export function countLabel(shown: number, total: number): string {
  const noun = total === 1 ? 'questão' : 'questões'
  return shown === total
    ? `${String(shown)} ${noun}`
    : `${String(shown)} de ${String(total)} ${noun}`
}
