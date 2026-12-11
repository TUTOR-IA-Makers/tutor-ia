import { useCallback, useMemo, useState } from 'react'

export function useSelection(selectableIds: readonly string[]) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())

  const selected = useMemo(
    () => selectableIds.filter((id) => picked.has(id)),
    [picked, selectableIds],
  )

  const toggle = useCallback((id: string, value: boolean) => {
    setPicked((current) => {
      const next = new Set(current)
      if (value) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const selectAll = useCallback(() => {
    setPicked((current) => new Set([...current, ...selectableIds]))
  }, [selectableIds])

  const clear = useCallback(() => {
    setPicked(new Set())
  }, [])

  return {
    selected,
    allSelected: selectableIds.length > 0 && selected.length === selectableIds.length,
    isSelected: (id: string) => picked.has(id),
    toggle,
    selectAll,
    clear,
  }
}
