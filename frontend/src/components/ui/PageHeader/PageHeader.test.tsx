import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { PageHeader } from './PageHeader'

describe('PageHeader', () => {
  it('renderiza título, subtítulo, descrição e ações', () => {
    render(
      <PageHeader
        title="Revisar questão"
        subtitle="Ano bissexto"
        description="Confira tudo"
        before={<span>voltar</span>}
        actions={<button type="button">Gerar</button>}
      />,
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Revisar questãoAno bissexto',
    )
    expect(screen.getByText('Confira tudo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gerar' })).toBeInTheDocument()
    expect(screen.getByText('voltar')).toBeInTheDocument()
  })

  it('mostra as ações quando meta é falso', () => {
    render(<PageHeader title="X" meta={false} actions={<button type="button">Gerar</button>} />)
    expect(screen.getByRole('button', { name: 'Gerar' })).toBeInTheDocument()
  })
})

describe('PageHeader com rótulo', () => {
  it('põe o rótulo fora do h1', () => {
    render(<PageHeader eyebrow="Revisar questão" title="Ano bissexto" />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Ano bissexto$/)
    expect(screen.getByText('Revisar questão')).toBeInTheDocument()
  })
})

describe('PageHeader com trilha', () => {
  it('liga os passos anteriores e marca o atual', () => {
    render(
      <MemoryRouter>
        <PageHeader
          crumbs={[
            { label: 'Biblioteca', to: '/biblioteca' },
            { label: 'Condicionais', to: '/biblioteca?conteudo=condicionais' },
            { label: 'Ano bissexto' },
          ]}
          title="Ano bissexto"
        />
      </MemoryRouter>,
    )
    const trail = screen.getByRole('navigation', { name: 'Trilha' })
    expect(within(trail).getByRole('link', { name: 'Biblioteca' })).toHaveAttribute(
      'href',
      '/biblioteca',
    )
    expect(within(trail).getByRole('link', { name: 'Condicionais' })).toBeInTheDocument()
    expect(within(trail).getByText('Ano bissexto')).toHaveAttribute('aria-current', 'page')
    expect(within(trail).getAllByRole('link')).toHaveLength(2)
  })
})
