import { act, renderHook } from '@testing-library/react'
import { useSelection } from './useSelection'

describe('useSelection', () => {
  it('só considera ids selecionáveis visíveis', () => {
    const { result, rerender } = renderHook(({ ids }) => useSelection(ids), {
      initialProps: { ids: ['a', 'b'] },
    })
    act(() => {
      result.current.toggle('a', true)
      result.current.toggle('b', true)
    })
    expect(result.current.selected).toEqual(['a', 'b'])
    rerender({ ids: ['b'] })
    expect(result.current.selected).toEqual(['b'])
    act(() => {
      result.current.toggle('b', false)
    })
    expect(result.current.selected).toEqual([])
    act(() => {
      result.current.toggle('b', true)
      result.current.clear()
    })
    expect(result.current.isSelected('b')).toBe(false)
  })

  it('seleciona todas as ids selecionáveis sem perder as já marcadas', () => {
    const { result } = renderHook(() => useSelection(['a', 'b', 'c']))
    expect(result.current.allSelected).toBe(false)
    act(() => {
      result.current.toggle('b', true)
    })
    act(() => {
      result.current.selectAll()
    })
    expect(result.current.selected).toEqual(['a', 'b', 'c'])
    expect(result.current.allSelected).toBe(true)
  })
})
