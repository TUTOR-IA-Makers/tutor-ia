import { screen, within } from '@testing-library/react'
import type { Submission } from '@/domain'
import { renderInRouter } from '@/test/render'
import { SubmissionResult } from './SubmissionResult'

const graded: Submission = {
  id: 's-1',
  activityId: 'a-1',
  studentName: 'Bia',
  submittedAt: '2026-12-07T12:00:00Z',
  state: 'AVALIADA',
  source: 'int main(void){}',
  failureReason: null,
  compiled: true,
  compilerOutput: '',
  grade: 5,
  functionalScore: 1,
  scopePenaltyApplied: 0.5,
  passedCount: 2,
  caseCount: 2,
  cases: [
    {
      number: 1,
      visibility: 'publico',
      passed: true,
      timedOut: false,
      crashed: false,
      input: '1 2',
      expectedOutput: '3',
      actualOutput: '3',
    },
    {
      number: 2,
      visibility: 'privado',
      passed: true,
      timedOut: false,
      crashed: false,
      input: null,
      expectedOutput: null,
      actualOutput: null,
    },
  ],
  scope: [{ structureId: 'for', rule: 'forbidden', satisfied: false, detail: 'Usada na linha 3.' }],
}

describe('SubmissionResult', () => {
  it('mostra a nota, o desconto pelas estruturas e esconde o caso oculto', () => {
    renderInRouter(<SubmissionResult submission={graded} />)
    expect(screen.getByText(/2 de 2 casos/)).toHaveTextContent('50% a menos')
    const hidden = screen.getByRole('listitem', { name: /Caso 2 \(oculto\)/ })
    expect(hidden).toHaveAccessibleName(/Passou/)
    expect(screen.getByText(/Casos ocultos: 1 de 1 passaram/)).toBeInTheDocument()
    expect(screen.getByText(/Usada na linha 3/)).toBeInTheDocument()
  })

  it('não mostra nota quando o servidor falhou', () => {
    renderInRouter(
      <SubmissionResult
        submission={{
          ...graded,
          state: 'FALHA_INFRA',
          grade: null,
          failureReason: 'Isso não conta como nota.',
        }}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Isso não conta como nota.')
    expect(screen.queryByText('/ 10')).toBeNull()
  })

  it('abre os casos que falharam e deixa fechados os que passaram', () => {
    const [first] = graded.cases
    if (!first) throw new Error('fixture')
    const failed = { ...first, number: 3, passed: false, actualOutput: '4' }
    renderInRouter(<SubmissionResult submission={{ ...graded, cases: [first, failed] }} />)
    const [passedCase, failedCase] = screen.getAllByRole('group')
    if (!failedCase) throw new Error('caso ausente')
    expect(passedCase).not.toHaveAttribute('open')
    expect(failedCase).toHaveAttribute('open')
    expect(within(failedCase).getByText('Sua saída')).toBeInTheDocument()
  })

  it('diz que o programa quebrou quando a saída estava certa mas a execução falhou', () => {
    const [first] = graded.cases
    if (!first) throw new Error('fixture')
    const crashed = { ...first, number: 3, passed: false, crashed: true }
    renderInRouter(<SubmissionResult submission={{ ...graded, cases: [crashed] }} />)
    expect(screen.getByText('Erro de execução')).toBeInTheDocument()
  })

  it('mostra o andamento enquanto corrige', () => {
    renderInRouter(<SubmissionResult submission={{ ...graded, state: 'AVALIANDO', grade: null }} />)
    expect(screen.getByText(/Compilando e executando/)).toHaveAttribute('role', 'status')
  })

  it('mostra a mensagem do compilador quando o código não compila', () => {
    renderInRouter(
      <SubmissionResult
        submission={{
          ...graded,
          compiled: false,
          grade: 0,
          compilerOutput: "erro: esperado ';'",
          cases: [],
        }}
      />,
    )
    expect(screen.getByText("erro: esperado ';'")).toBeInTheDocument()
    expect(screen.getByText(/não compilou/)).toBeInTheDocument()
  })
})
