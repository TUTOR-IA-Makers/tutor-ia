import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { blockingViolations } from '@/test/axe'
import { Slider } from './Slider'

function Harness({ onChange }: { onChange?: (value: number) => void }) {
  const [value, setValue] = useState(1200)
  return (
    <Slider
      min={500}
      max={3500}
      step={50}
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange?.(next)
      }}
      label="Dificuldade"
      valueText={(rating) => `${String(rating)} pontos`}
    />
  )
}

describe('Slider', () => {
  it('expõe um controle com valor textual', () => {
    render(<Harness />)
    const slider = screen.getByRole('slider', { name: 'Dificuldade' })
    expect(slider).toHaveAttribute('aria-valuetext', '1200 pontos')
    expect(slider).toHaveAttribute('step', '50')
    expect(slider).toHaveValue('1200')
  })

  it('devolve o número escolhido', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    fireEvent.change(screen.getByRole('slider', { name: 'Dificuldade' }), {
      target: { value: '1700' },
    })
    expect(onChange).toHaveBeenLastCalledWith(1700)
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '1700 pontos')
  })

  it('não tem violações sérias de acessibilidade', async () => {
    const { container } = render(<Harness />)
    expect(await blockingViolations(container)).toEqual([])
  })
})
