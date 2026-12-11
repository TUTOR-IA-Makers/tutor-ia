import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { EditableNumber } from './EditableNumber'

const clamp = (n: number) => Math.min(20, Math.max(1, n))

function Harness({ onCommit }: { onCommit?: (n: number) => void }) {
  const [value, setValue] = useState(6)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onCommit?.(-1)
      }}
    >
      <EditableNumber
        value={value}
        normalize={clamp}
        maxLength={3}
        label="Quantidade"
        onCommit={(next) => {
          setValue(next)
          onCommit?.(next)
        }}
      />
    </form>
  )
}

const field = () => screen.getByRole('textbox', { name: 'Quantidade' })

describe('EditableNumber', () => {
  it('mostra o valor e aceita só dígitos', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(field()).toHaveValue('6')
    await user.click(field())
    await user.keyboard('1a-.e2')
    expect(field()).toHaveValue('12')
  })

  it('confirma com Enter sem enviar o formulário', async () => {
    const user = userEvent.setup()
    const onCommit = vi.fn()
    render(<Harness onCommit={onCommit} />)
    await user.click(field())
    await user.keyboard('9{Enter}')
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(9)
    expect(field()).toHaveValue('9')
  })

  it.each([
    ['99', '20'],
    ['0', '1'],
    ['7', '7'],
  ])('ao sair do campo ajusta %s para %s', async (typed, expected) => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(field())
    await user.keyboard(typed)
    await user.tab()
    expect(field()).toHaveValue(expected)
  })

  it('volta ao valor anterior quando fica vazio', async () => {
    const user = userEvent.setup()
    const onCommit = vi.fn()
    render(<Harness onCommit={onCommit} />)
    await user.click(field())
    await user.keyboard('{Backspace}')
    await user.tab()
    expect(field()).toHaveValue('6')
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('cancela com Esc', async () => {
    const user = userEvent.setup()
    const onCommit = vi.fn()
    render(<Harness onCommit={onCommit} />)
    await user.click(field())
    await user.keyboard('15{Escape}')
    expect(field()).toHaveValue('6')
    expect(onCommit).not.toHaveBeenCalled()
  })
})
