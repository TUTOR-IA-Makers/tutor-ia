// The student's way through a class: where to pick up, how far they are and
// what they have earned (ADR-0029). Pure functions of what the API returned;
// nothing here is stored, so the same data always gives the same answer.
import type { ActivitySummary, ClassroomDetail, Section, Unit } from './classroom'

/** A question the student has sent at least once. A zero still counts. */
export function isAnswered(question: ActivitySummary): boolean {
  return question.submissionCount > 0
}

export type UnitState = 'vazia' | 'nova' | 'andamento' | 'concluida'

export function unitState(unit: Unit): UnitState {
  const answered = unit.questions.filter(isAnswered).length
  if (unit.questions.length === 0) return 'vazia'
  if (answered === 0) return 'nova'
  return answered === unit.questions.length ? 'concluida' : 'andamento'
}

/** The question the list's "Continuar" opens: the first one not sent yet. */
export function nextQuestion(unit: Unit): ActivitySummary | undefined {
  return unit.questions.find((question) => !isAnswered(question))
}

/** The answered question worth another try: the lowest best grade, first in order on a tie. */
function weakestQuestion(unit: Unit): ActivitySummary | undefined {
  return unit.questions.reduce<ActivitySummary | undefined>((weakest, question) => {
    if (!weakest) return question
    return (question.bestGrade ?? 0) < (weakest.bestGrade ?? 0) ? question : weakest
  }, undefined)
}

export interface UnitPlace {
  classroom: ClassroomDetail
  section: Section
  unit: Unit
}

/** Every list of the classes, in the order the screens show them. */
export function unitsInOrder(classrooms: readonly ClassroomDetail[]): UnitPlace[] {
  return classrooms.flatMap((classroom) =>
    classroom.sections.flatMap((section) =>
      section.items.flatMap((item) =>
        item.kind === 'lista' ? [{ classroom, section, unit: item.unit }] : [],
      ),
    ),
  )
}

export type Resume =
  | (UnitPlace & {
      kind: 'comecar' | 'continuar' | 'rever'
      question: ActivitySummary
      /** 1-based, among the list's questions. */
      position: number
    })
  | { kind: 'aguardando'; classroom: ClassroomDetail }
  | { kind: 'sem-turma' }

/**
 * Where "Continue de onde parou" leads. A list already started comes first,
 * at the question its own "Continuar" would open; then the first list not
 * started; then, with everything sent, the question with the lowest grade.
 * Lists are taken in the order the classes and their sections are shown, so a
 * reload gives the same answer.
 */
export function resumeFrom(classrooms: readonly ClassroomDetail[]): Resume {
  const first = classrooms[0]
  if (!first) return { kind: 'sem-turma' }
  const places = unitsInOrder(classrooms)
  const at = (
    place: UnitPlace,
    kind: 'comecar' | 'continuar' | 'rever',
    question?: ActivitySummary,
  ) =>
    question
      ? { ...place, kind, question, position: place.unit.questions.indexOf(question) + 1 }
      : undefined
  const started = places.find((place) => unitState(place.unit) === 'andamento')
  const fresh = places.find((place) => unitState(place.unit) === 'nova')
  const done = places.filter((place) => unitState(place.unit) === 'concluida')
  const weakest = done
    .map((place) => ({ place, question: weakestQuestion(place.unit) }))
    .reduce<{ place: UnitPlace; question: ActivitySummary | undefined } | undefined>(
      (best, entry) =>
        !best || (entry.question?.bestGrade ?? 0) < (best.question?.bestGrade ?? 0) ? entry : best,
      undefined,
    )
  return (
    (started && at(started, 'continuar', nextQuestion(started.unit))) ??
    (fresh && at(fresh, 'comecar', fresh.unit.questions[0])) ??
    (weakest && at(weakest.place, 'rever', weakest.question)) ?? {
      kind: 'aguardando',
      classroom: first,
    }
  )
}

export interface ClassroomProgress {
  answered: number
  total: number
  lists: number
  materials: number
}

export function classroomProgress(classroom: ClassroomDetail): ClassroomProgress {
  const units = unitsInOrder([classroom]).map((place) => place.unit)
  const questions = units.flatMap((unit) => unit.questions)
  return {
    answered: questions.filter(isAnswered).length,
    total: questions.length,
    lists: units.length,
    materials: classroom.sections.reduce(
      (sum, section) => sum + section.items.filter((item) => item.kind === 'material').length,
      0,
    ),
  }
}

export interface Milestone {
  id: string
  title: string
  done: boolean
  detail: string
}

const ORDINALS = ['primeira', 'segunda', 'terceira', 'quarta', 'quinta']
const COUNTS = ['', '', 'duas', 'três', 'quatro', 'cinco']

function missing(count: number): string {
  return count === 1 ? 'Falta responder 1 questão' : `Faltam ${String(count)} questões`
}

/** A short trail for the class: the first submission, each list, then all of them. */
export function milestones(classroom: ClassroomDetail): Milestone[] {
  const units = unitsInOrder([classroom])
    .map((place) => place.unit)
    .filter((unit) => unit.questions.length > 0)
  const { answered, total } = classroomProgress(classroom)
  const trail: Milestone[] = [
    {
      id: 'primeiro-envio',
      title: 'Primeiro envio',
      done: answered > 0,
      detail: answered > 0 ? 'Concluído' : 'Envie a solução de qualquer questão',
    },
  ]
  units.forEach((unit, index) => {
    const left = unit.questions.filter((question) => !isAnswered(question)).length
    trail.push({
      id: `lista-${unit.id}`,
      title:
        index < ORDINALS.length
          ? `Completar a ${ORDINALS[index] ?? ''} lista`
          : `Completar ${unit.title}`,
      done: left === 0,
      detail: left === 0 ? 'Concluído' : missing(left),
    })
  })
  if (units.length > 1) {
    trail.push({
      id: 'todas',
      title:
        units.length < COUNTS.length
          ? `Completar as ${COUNTS[units.length] ?? ''} listas`
          : 'Completar todas as listas',
      done: answered === total,
      detail: answered === total ? 'Concluído' : missing(total - answered),
    })
  }
  return trail
}

// The API's ids for a matrix; the catalogue has used both spellings.
const MATRIX_IDS = new Set(['matriz', 'matrizes'])

/** Whether "Explore o exemplo" fits the activity: for now, reading a matrix. */
export function hasMatrixPractice(activity: { required: readonly string[] }): boolean {
  return activity.required.some((id) => MATRIX_IDS.has(id))
}

export interface Achievement {
  id: 'primeiro-envio' | 'leitura-matrizes'
  title: string
  done: boolean
  detail: string
}

/**
 * Personal and quiet: what the student did, or the next small step. No points,
 * no ranking, no streaks. "Leitura de matrizes" shows only where a class has
 * a matrix question to practise on.
 */
export function achievements(classrooms: readonly ClassroomDetail[]): Achievement[] {
  const places = unitsInOrder(classrooms)
  const questions = places.flatMap((place) => place.unit.questions)
  const sent = questions.some(isAnswered)
  const list: Achievement[] = [
    {
      id: 'primeiro-envio',
      title: 'Primeiro envio',
      done: sent,
      detail: sent
        ? 'Você enviou sua primeira solução em C.'
        : 'Em aberto · Envie a solução de qualquer questão, mesmo sem acertar tudo.',
    },
  ]
  const matrix = places.flatMap((place) =>
    place.unit.questions
      .filter(hasMatrixPractice)
      .map((question) => ({ question, number: place.unit.questions.indexOf(question) + 1 })),
  )
  const solved = matrix.find(({ question }) => question.practiced === true)
  const open = matrix[0]
  if (solved ?? open) {
    list.push({
      id: 'leitura-matrizes',
      title: 'Leitura de matrizes',
      done: solved !== undefined,
      detail: solved
        ? 'Você acertou a saída de um exemplo com matriz.'
        : `Em aberto · Acerte a saída do exemplo da questão ${String(open?.number ?? '')}.`,
    })
  }
  return list
}
