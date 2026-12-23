import type { Role } from '@/domain'

export interface NavItem {
  to: string
  label: string
  /** Other paths that live under this item, so it stays highlighted there:
   * generating and reviewing a question happen inside the library. */
  section: readonly string[]
}

const CLASSROOM_PAGES = ['/turmas', '/listas', '/atividades', '/envios'] as const

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/biblioteca', label: 'Biblioteca', section: ['/biblioteca', '/gerar', '/questoes'] },
  { to: '/turmas', label: 'Turmas', section: CLASSROOM_PAGES },
  { to: '/ajuda', label: 'Ajuda', section: ['/ajuda'] },
]

// A student sees only their classes (ADR-0027).
export const STUDENT_NAV_ITEMS: readonly NavItem[] = [
  { to: '/inicio', label: 'Início', section: ['/inicio'] },
  { to: '/turmas', label: 'Minhas turmas', section: CLASSROOM_PAGES },
]

export function navItemsFor(role: Role): readonly NavItem[] {
  return role === 'aluno' ? STUDENT_NAV_ITEMS : NAV_ITEMS
}
