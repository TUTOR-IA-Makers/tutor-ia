// One role per account (ADR-0027): a teacher generates questions and runs
// classes; a student joins classes and submits code. The screens follow it.
export const ROLES = ['professor', 'aluno'] as const
export type Role = (typeof ROLES)[number]

export interface Teacher {
  name: string
  department: string
  role: Role
}

/** Where an account lands after signing in, and where the brand link goes. */
export function homePath(role: Role): string {
  return role === 'aluno' ? '/inicio' : '/biblioteca'
}

export function initials(name: string): string {
  const words = name
    .split(/\s+/)
    .filter((word) => word.length > 0 && !/^(profa?|dra?|me|msc)\.?$/i.test(word))
    .filter((word) => !/^(da|de|do|das|dos|e)$/i.test(word))
  const first = words[0]?.charAt(0) ?? ''
  const last = words.length > 1 ? (words.at(-1)?.charAt(0) ?? '') : ''
  return `${first}${last}`.toUpperCase() || '?'
}
