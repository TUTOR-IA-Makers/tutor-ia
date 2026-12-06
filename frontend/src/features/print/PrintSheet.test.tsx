import { screen, within } from '@testing-library/react'
import type { Question } from '@/domain'
import { seedQuestions } from '@/services/mock'
import { renderWithProviders } from '@/test/render'
import { PrintSheet } from './PrintSheet'

function seed(id: string): Question {
  const question = seedQuestions().find((item) => item.id === id)
  if (!question) throw new Error(`fixture ${id} ausente`)
  return question
}

describe('PrintSheet', () => {
  it('monta a lista com a marca, os campos do aluno e as questões numeradas', () => {
    renderWithProviders(<PrintSheet questions={[seed('q-0138'), seed('q-0139')]} />)
    expect(screen.getByRole('heading', { name: 'Lista de exercícios' })).toBeInTheDocument()
    expect(screen.getByText('Tecnologia para quem ensina')).toBeInTheDocument()
    for (const field of ['Nome', 'Matrícula', 'Turma', 'Data']) {
      expect(screen.getByText(field)).toBeInTheDocument()
    }
    expect(
      screen.getByRole('heading', { name: 'Questão 1: Maior de três números' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Questão 2: Cálculo de média ponderada' }),
    ).toBeInTheDocument()
  })

  it('mostra só os casos públicos como exemplo e nunca a solução', () => {
    const question = seed('q-0141')
    const [publicCase] = question.testCases
    const privateCase = question.testCases.find(({ visibility }) => visibility === 'privado')
    if (!publicCase || !privateCase || !question.solution) throw new Error('fixture incompleta')
    renderWithProviders(<PrintSheet questions={[question]} />)

    const examples = screen.getByRole('list', { name: 'Exemplos da questão 1' })
    expect(within(examples).getAllByRole('listitem')).toHaveLength(
      question.testCases.filter(({ visibility }) => visibility === 'publico').length,
    )
    expect(screen.queryByText(privateCase.expectedOutput)).toBeNull()
    expect(screen.queryByText(question.solution.trim().split('\n')[0] ?? '')).toBeNull()
  })
})
