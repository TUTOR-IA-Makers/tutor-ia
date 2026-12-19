// The reference scenario of the student's journey (ADR-0029), as the API would
// answer it: Semana 5 with three materials and a list of three questions (10,0,
// 0,0 and one not sent), Semana 6 with a list of two questions not sent.
import type {
  Activity,
  ActivitySummary,
  ClassroomDetail,
  ClassroomSummary,
  Material,
  Section,
  Unit,
} from '@/domain'
import type { Services } from '@/services'
import { MOCK_STUDENT_ACCOUNT } from '@/services/mock/fixtures'
import { createTestServices } from './render'

const AT = '2026-12-08T12:00:00+00:00'

export function question(
  id: string,
  title: string,
  overrides: Partial<ActivitySummary> = {},
): ActivitySummary {
  return {
    id,
    unitId: null,
    title,
    publishedAt: AT,
    required: [],
    practiced: false,
    submissionCount: 0,
    bestGrade: null,
    ...overrides,
  }
}

function material(id: string, sectionId: string, title: string, kind: Material['kind']): Material {
  return {
    id,
    sectionId,
    title,
    kind,
    url: kind === 'link' ? 'https://example.edu/slides' : null,
    body: kind === 'texto' ? 'Leia da entrada padrão.' : '',
    fileName: kind === 'arquivo' ? 'aula-5.pdf' : null,
    contentType: kind === 'arquivo' ? 'application/pdf' : null,
    size: kind === 'arquivo' ? 2048 : null,
    createdAt: AT,
  }
}

export function unit(
  id: string,
  section: { id: string; title: string },
  title: string,
  questions: ActivitySummary[],
): Unit {
  return {
    id,
    classroomId: 'turma-apc',
    classroomName: 'Algoritmos e Programação',
    sectionId: section.id,
    sectionTitle: section.title,
    title,
    description: '',
    questions: questions.map((item) => ({ ...item, unitId: id })),
  }
}

export interface ScenarioOptions {
  /** Q3's practice solved already. */
  practiced?: boolean
  /** Every question sent: Q3 with 6,0 and Semana 6 with 8,0 and 9,0. */
  allSent?: boolean
}

export function referenceClassroom(options: ScenarioOptions = {}): ClassroomDetail {
  const week5 = { id: 'semana-5', title: 'Semana 5 — Vetores e funções' }
  const week6 = { id: 'semana-6', title: 'Semana 6 — Matrizes' }
  const sent = (grade: number) => ({ submissionCount: 1, bestGrade: grade })
  const list1 = unit('lista-1', week5, 'Lista 1 — Vetores e funções', [
    question('q1', 'Contagem de números pares', sent(10)),
    question('q2', 'Cálculo da média de notas', sent(0)),
    question('q3', 'Contagem de elementos em matriz', {
      required: ['matriz', 'funcao'],
      practiced: options.practiced ?? false,
      ...(options.allSent ? sent(6) : {}),
    }),
  ])
  const list2 = unit('lista-2', week6, 'Lista 2 — Matrizes', [
    question('q4', 'Soma da diagonal', options.allSent ? sent(8) : {}),
    question('q5', 'Matriz transposta', options.allSent ? sent(9) : {}),
  ])
  const sections: Section[] = [
    {
      ...week5,
      description: 'Leia os slides antes de começar a lista.',
      items: [
        { kind: 'material', material: material('m1', week5.id, 'Slides — Aula 5', 'link') },
        { kind: 'material', material: material('m2', week5.id, 'Aula 5 (PDF)', 'arquivo') },
        {
          kind: 'material',
          material: material('m3', week5.id, 'Como responder as questões', 'texto'),
        },
        { kind: 'lista', unit: list1 },
      ],
    },
    { ...week6, description: '', items: [{ kind: 'lista', unit: list2 }] },
  ]
  return {
    ...summaryOf('turma-apc', 'Algoritmos e Programação'),
    sections,
    activities: [...list1.questions, ...list2.questions],
    students: null,
  }
}

export function summaryOf(id: string, name: string): ClassroomSummary {
  return {
    id,
    name,
    teacherName: 'Hugo Sousa Rosa',
    joinCode: null,
    studentCount: null,
    activityCount: 5,
    unitCount: 2,
  }
}

/** A class with materials and no list yet. */
export function classroomWithoutLists(): ClassroomDetail {
  const section = { id: 'semana-1', title: 'Semana 1 — Boas-vindas' }
  return {
    ...summaryOf('turma-nova', 'Laboratório de Programação'),
    activityCount: 0,
    unitCount: 0,
    sections: [
      {
        ...section,
        description: '',
        items: [
          { kind: 'material', material: material('m9', section.id, 'Plano de ensino', 'link') },
        ],
      },
    ],
    activities: [],
    students: null,
  }
}

/** Q3 as the activity page loads it, with the demo matrix as its public example. */
export function matrixActivity(practiced = false): Activity {
  return {
    id: 'q3',
    classroomId: 'turma-apc',
    classroomName: 'Algoritmos e Programação',
    unitId: 'lista-1',
    unitTitle: 'Lista 1 — Vetores e funções',
    title: 'Contagem de elementos em matriz',
    publishedAt: AT,
    statement: 'Quantas vezes o número 2 aparece na matriz?',
    inputDescription: 'Uma matriz 3 × 3.',
    outputDescription: 'A contagem.',
    examples: [{ input: '2 4 2\n1 2 7\n9 6 2', output: '4' }],
    caseCount: 4,
    structures: { required: ['matriz', 'funcao'], forbidden: [] },
    scopePenalty: 0.5,
    practiced,
    submissions: [],
    results: null,
  }
}

/**
 * The mock services, signed in as the student, with the class service
 * answering from the given classes. Practice checks the demo matrix and
 * remembers a solve, so returning home shows the achievement.
 */
export async function studentServices(classrooms: () => ClassroomDetail[]): Promise<{
  services: Services
  practiced: () => boolean
}> {
  const base = createTestServices()
  await base.session.login(MOCK_STUDENT_ACCOUNT)
  let solved = false
  const current = () =>
    classrooms().map((classroom) => (solved ? referenceWithPractice(classroom) : classroom))
  const services: Services = {
    ...base,
    classroom: {
      ...base.classroom,
      list: () =>
        Promise.resolve(current().map((classroom) => summaryOf(classroom.id, classroom.name))),
      get: (id) => {
        const found = current().find((classroom) => classroom.id === id)
        return found ? Promise.resolve(found) : Promise.reject(new Error('not found'))
      },
      unit: (id) => {
        for (const classroom of current())
          for (const section of classroom.sections)
            for (const item of section.items)
              if (item.kind === 'lista' && item.unit.id === id) return Promise.resolve(item.unit)
        return Promise.reject(new Error('not found'))
      },
      activity: () => Promise.resolve(matrixActivity(solved)),
      practice: (_id, answer) => {
        const correct = answer.trim() === '4'
        const firstTime = correct && !solved
        if (correct) solved = true
        return Promise.resolve({ correct, firstTime })
      },
    },
  }
  return { services, practiced: () => solved }
}

function referenceWithPractice(classroom: ClassroomDetail): ClassroomDetail {
  return {
    ...classroom,
    sections: classroom.sections.map((section) => ({
      ...section,
      items: section.items.map((item) =>
        item.kind === 'lista'
          ? {
              ...item,
              unit: {
                ...item.unit,
                questions: item.unit.questions.map((q) =>
                  q.id === 'q3' ? { ...q, practiced: true } : q,
                ),
              },
            }
          : item,
      ),
    })),
  }
}
