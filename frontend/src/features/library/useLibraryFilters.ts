import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import {
  filtersToParams,
  nextSort,
  parseFilters,
  parseSort,
  parseView,
  sortToParams,
  viewToParams,
  type LibraryFilters,
  type LibrarySort,
  type LibraryViewMode,
  type SortKey,
} from '@/domain'

/** Everything lives in the address, so a copied link opens the same screen. */
export function useLibraryFilters() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => parseFilters(params), [params])
  const sort = useMemo(() => parseSort(params), [params])
  const view = useMemo(() => parseView(params), [params])

  const write = useCallback(
    (next: { filters: LibraryFilters; sort: LibrarySort; view: LibraryViewMode }) => {
      const query = filtersToParams(next.filters)
      for (const part of [sortToParams(next.sort), viewToParams(next.view)]) {
        part.forEach((value, key) => {
          query.set(key, value)
        })
      }
      setParams(query, { replace: true })
    },
    [setParams],
  )

  const update = useCallback(
    (patch: Partial<LibraryFilters>) => {
      write({ filters: { ...filters, ...patch }, sort, view })
    },
    [filters, sort, view, write],
  )

  const clear = useCallback(() => {
    write({
      filters: { search: '', contentIds: [], difficulties: [], statuses: [] },
      sort,
      view,
    })
  }, [sort, view, write])

  const toggleSort = useCallback(
    (key: SortKey) => {
      write({ filters, sort: nextSort(sort, key), view })
    },
    [filters, sort, view, write],
  )

  const setView = useCallback(
    (next: LibraryViewMode) => {
      write({ filters, sort, view: next })
    },
    [filters, sort, write],
  )

  return { filters, update, clear, sort, toggleSort, view, setView }
}
