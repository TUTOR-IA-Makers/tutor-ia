import {
  classroomWithoutLists,
  question,
  referenceClassroom,
  summaryOf,
  unit,
} from '@/test/journeyScenario'
import {
  achievements,
  classroomProgress,
  hasMatrixPractice,
  milestones,
  nextQuestion,
  resumeFrom,
  unitState,
} from './journey'

describe('percurso do aluno', () => {
  it('retoma na próxima questão da lista em andamento', () => {
    const resume = resumeFrom([referenceClassroom()])
    expect(resume).toMatchObject({ kind: 'continuar', question: { id: 'q3' }, position: 3 })
    if (resume.kind !== 'continuar') throw new Error('expected a list in progress')
    expect(resume.section.title).toBe('Semana 5 — Vetores e funções')
    expect(resume.unit.questions).toHaveLength(3)
  })

  it('dá a mesma resposta para os mesmos dados', () => {
    expect(resumeFrom([referenceClassroom()])).toEqual(resumeFrom([referenceClassroom()]))
  })

  it('começa pela primeira questão quando nada foi enviado', () => {
    const section = { id: 's', title: 'Semana 1' }
    const fresh = {
      ...referenceClassroom(),
      sections: [
        {
          ...section,
          description: '',
          items: [
            {
              kind: 'lista' as const,
              unit: unit('l', section, 'Lista 1', [question('a', 'A'), question('b', 'B')]),
            },
          ],
        },
      ],
    }
    expect(resumeFrom([fresh])).toMatchObject({ kind: 'comecar', question: { id: 'a' } })
  })

  it('com tudo enviado, oferece rever a questão de menor nota', () => {
    expect(resumeFrom([referenceClassroom({ allSent: true })])).toMatchObject({
      kind: 'rever',
      question: { id: 'q2', bestGrade: 0 },
    })
  })

  it('espera a primeira lista, e sem turma pede o código', () => {
    expect(resumeFrom([classroomWithoutLists()])).toMatchObject({ kind: 'aguardando' })
    expect(resumeFrom([])).toEqual({ kind: 'sem-turma' })
  })

  it('prefere uma lista em andamento de outra turma a começar uma nova', () => {
    const other = { ...classroomWithoutLists(), ...summaryOf('outra', 'Outra turma') }
    expect(resumeFrom([other, referenceClassroom()])).toMatchObject({
      kind: 'continuar',
      classroom: { id: 'turma-apc' },
    })
  })

  it('conta respondidas, listas e materiais; nota zero conta como envio', () => {
    expect(classroomProgress(referenceClassroom())).toEqual({
      answered: 2,
      total: 5,
      lists: 2,
      materials: 3,
    })
  })

  it('classifica as listas e acha a próxima questão', () => {
    const [list1, list2] = referenceClassroom().sections.flatMap((section) =>
      section.items.flatMap((item) => (item.kind === 'lista' ? [item.unit] : [])),
    )
    if (!list1 || !list2) throw new Error('the scenario has two lists')
    expect(unitState(list1)).toBe('andamento')
    expect(unitState(list2)).toBe('nova')
    expect(nextQuestion(list1)?.id).toBe('q3')
    expect(unitState({ ...list1, questions: [] })).toBe('vazia')
  })

  it('monta a trilha com o primeiro envio e as listas publicadas', () => {
    expect(milestones(referenceClassroom())).toEqual([
      { id: 'primeiro-envio', title: 'Primeiro envio', done: true, detail: 'Concluído' },
      {
        id: 'lista-lista-1',
        title: 'Completar a primeira lista',
        done: false,
        detail: 'Falta responder 1 questão',
      },
      {
        id: 'lista-lista-2',
        title: 'Completar a segunda lista',
        done: false,
        detail: 'Faltam 2 questões',
      },
      { id: 'todas', title: 'Completar as duas listas', done: false, detail: 'Faltam 3 questões' },
    ])
  })

  it('dá as conquistas pelo que o aluno fez', () => {
    const [first, reading] = achievements([referenceClassroom()])
    expect(first).toMatchObject({ id: 'primeiro-envio', done: true })
    expect(reading).toMatchObject({
      id: 'leitura-matrizes',
      done: false,
      detail: 'Em aberto · Acerte a saída do exemplo da questão 3.',
    })
    expect(achievements([referenceClassroom({ practiced: true })])[1]?.done).toBe(true)
    expect(achievements([classroomWithoutLists()])).toEqual([
      expect.objectContaining({ id: 'primeiro-envio', done: false }),
    ])
  })

  it('só oferece a prática de leitura em questões com matriz', () => {
    expect(hasMatrixPractice({ required: ['matriz'] })).toBe(true)
    expect(hasMatrixPractice({ required: ['matrizes', 'for'] })).toBe(true)
    expect(hasMatrixPractice({ required: ['vetor'] })).toBe(false)
  })
})
