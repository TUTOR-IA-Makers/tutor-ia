/** `section` lists the paths that belong to the item: generating and reviewing a
 * question happen inside the library, so the Library link stays marked there. */
export const NAV_ITEMS = [
  { to: '/biblioteca', label: 'Biblioteca', section: ['/biblioteca', '/gerar', '/questoes'] },
  { to: '/ajuda', label: 'Ajuda', section: ['/ajuda'] },
] as const
