export function selectionLabel(count: number): string {
  return count === 1
    ? '1 questão aprovada selecionada'
    : `${String(count)} questões aprovadas selecionadas`
}

export function selectedLabel(count: number): string {
  return count === 1 ? '1 questão selecionada' : `${String(count)} questões selecionadas`
}
