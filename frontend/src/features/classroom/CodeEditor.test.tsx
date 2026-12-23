import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { CodeEditor } from './CodeEditor'

function Harness({
  initial = '',
  onSubmit = vi.fn(),
}: {
  initial?: string
  onSubmit?: () => void
}) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <CodeEditor
        aria-label="Código"
        value={value}
        onChange={setValue}
        onSubmitShortcut={onSubmit}
      />
      <button type="button">depois</button>
    </>
  )
}

describe('CodeEditor', () => {
  it('Tab indenta em vez de sair do campo', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const field = screen.getByRole('textbox', { name: 'Código' })
    await user.click(field)
    await user.keyboard('{Tab}x')
    expect(field).toHaveValue('    x')
    expect(field).toHaveFocus()
  })

  it('Esc libera o Tab para sair do editor', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('textbox', { name: 'Código' }))
    await user.keyboard('{Escape}{Tab}')
    expect(screen.getByRole('button', { name: 'depois' })).toHaveFocus()
  })

  it('Enter mantém a indentação e entra um nível depois de {', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const field = screen.getByRole('textbox', { name: 'Código' })
    await user.click(field)
    await user.keyboard('int main(void) {{{Enter}x')
    expect(field).toHaveValue('int main(void) {\n    x')
  })

  it('Ctrl + Enter envia', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<Harness onSubmit={onSubmit} />)
    await user.click(screen.getByRole('textbox', { name: 'Código' }))
    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(onSubmit).toHaveBeenCalledOnce()
  })

  it('conta as linhas', () => {
    render(<Harness initial={'a\nb\nc'} />)
    expect(screen.getByText(/3 linhas/)).toBeInTheDocument()
  })
})
