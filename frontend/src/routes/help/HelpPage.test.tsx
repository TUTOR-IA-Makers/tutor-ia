import { screen } from '@testing-library/react'
import { renderInRouter } from '@/test/render'
import { HelpPage } from './HelpPage'

describe('HelpPage', () => {
  it('explica estados, importação e glossário, sem status do servidor', () => {
    renderInRouter(<HelpPage />)
    expect(screen.getByRole('heading', { level: 1, name: 'Ajuda' })).toBeInTheDocument()
    expect(screen.getByText('Falhou na verificação')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Como importar no Moodle' })).toBeInTheDocument()
    const term = screen.getByText('Dificuldade', { selector: 'dt' })
    expect(term.nextElementSibling).toHaveTextContent(/de 500 a 3500/)
    expect(screen.queryByRole('region', { name: 'Status do servidor' })).toBeNull()
  })
})
