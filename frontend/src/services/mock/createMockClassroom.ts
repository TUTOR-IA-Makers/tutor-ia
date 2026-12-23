import type {
  Activity,
  ActivitySummary,
  ClassroomDetail,
  ClassroomSummary,
  Material,
  Question,
  Section,
  Submission,
  SubmissionSummary,
  Teacher,
  Unit,
} from '@/domain'
import { normalizeJoinCode } from '@/domain'
import { HttpError } from '@/lib/http'
import type { ClassroomService } from '../contracts'

// The mock only stands in for the API so the screens can be built and tested
// without a server. Its "grade" is a toy (code that prints something passes),
// nothing like the real one, which compiles and runs the code in the sandbox.

export interface MockAccount extends Teacher {
  id: string
}

export const MOCK_JOIN_CODE = 'DEMO26'

interface StoredClassroom {
  id: string
  name: string
  teacherId: string
  teacherName: string
  joinCode: string
  students: { id: string; name: string; enrolledAt: string }[]
}

interface StoredSection {
  id: string
  classroomId: string
  title: string
  description: string
}

interface StoredUnit {
  id: string
  classroomId: string
  sectionId: string
  title: string
  description: string
  position: number
}

interface StoredActivity {
  activity: Omit<Activity, 'submissions' | 'results' | 'unitTitle' | 'practiced'>
  position: number
  forbidden: string[]
}

interface StoredMaterial {
  material: Material
  classroomId: string
  position: number
  url: string
}

interface StoredSubmission {
  submission: Submission
  studentId: string
  polls: number
}

interface Options {
  wait: (signal?: AbortSignal) => Promise<void>
  account: () => MockAccount
  question: (id: string) => Question | undefined
  now: () => number
  seed?: { teacher: MockAccount; student: MockAccount; questionId: string }
}

const notFound = (what: string) => new HttpError(404, `${what} não encontrada.`)
const forbidden = () => new HttpError(403, 'Esta ação não é do seu perfil.')

export function createMockClassroom({
  wait,
  account,
  question,
  now,
  seed,
}: Options): ClassroomService {
  const classrooms = new Map<string, StoredClassroom>()
  const sections = new Map<string, StoredSection>()
  const units = new Map<string, StoredUnit>()
  const activities = new Map<string, StoredActivity>()
  const materials = new Map<string, StoredMaterial>()
  const submissions = new Map<string, StoredSubmission>()
  // `${studentId}:${activityId}` for each solved practice.
  const practices = new Set<string>()
  let sequence = 0
  const nextId = (prefix: string) => {
    sequence += 1
    return `${prefix}-${String(sequence)}`
  }
  const stamp = () => new Date(now()).toISOString()
  const teacher = () => account().role === 'professor'

  const visible = (id: string): StoredClassroom => {
    const me = account()
    const found = classrooms.get(id)
    const mine =
      found &&
      (me.role === 'professor'
        ? found.teacherId === me.id
        : found.students.some((student) => student.id === me.id))
    if (!found || !mine) throw notFound('Turma')
    return found
  }

  const visibleSection = (id: string): StoredSection => {
    const section = sections.get(id)
    if (!section) throw notFound('Seção')
    visible(section.classroomId)
    return section
  }

  const visibleUnit = (id: string): StoredUnit => {
    const unit = units.get(id)
    if (!unit) throw notFound('Lista')
    visible(unit.classroomId)
    return unit
  }

  const unitsOf = (classroomId: string) =>
    [...units.values()].filter((unit) => unit.classroomId === classroomId)

  const nextQuestion = (unitId: string) =>
    Math.max(
      -1,
      ...[...activities.values()]
        .filter((item) => item.activity.unitId === unitId)
        .map((item) => item.position),
    ) + 1

  // Lists and materials share one sequence per section, so they interleave.
  const nextInSection = (sectionId: string) =>
    Math.max(
      -1,
      ...[...units.values()].filter((item) => item.sectionId === sectionId).map((u) => u.position),
      ...[...materials.values()]
        .filter((item) => item.material.sectionId === sectionId)
        .map((item) => item.position),
    ) + 1

  const summary = (classroom: StoredClassroom): ClassroomSummary => ({
    id: classroom.id,
    name: classroom.name,
    teacherName: classroom.teacherName,
    joinCode: teacher() ? classroom.joinCode : null,
    studentCount: teacher() ? classroom.students.length : null,
    activityCount: [...activities.values()].filter(
      (stored) => stored.activity.classroomId === classroom.id,
    ).length,
    unitCount: unitsOf(classroom.id).length,
  })

  const settle = (stored: StoredSubmission): Submission => {
    // One poll in the queue, then graded: enough for the screen to show both.
    stored.polls += 1
    if (stored.submission.state === 'ENFILEIRADA' && stored.polls > 1) {
      const activity = activities.get(stored.submission.activityId)
      const source = stored.submission.source
      const prints = /printf|puts/.test(source)
      const caseCount = activity?.activity.caseCount ?? 0
      const usesForbidden = (activity?.forbidden ?? []).filter((id) =>
        id === 'lacos' ? /\b(for|while)\b/.test(source) : source.includes(id),
      )
      const penalty = usesForbidden.length > 0 ? (activity?.activity.scopePenalty ?? 0) : 0
      const functional = prints ? 1 : 0
      stored.submission = {
        ...stored.submission,
        state: 'AVALIADA',
        compiled: true,
        compilerOutput: '',
        functionalScore: functional,
        scopePenaltyApplied: penalty,
        grade: Math.round(1000 * functional * (1 - penalty)) / 100,
        passedCount: prints ? caseCount : 0,
        caseCount,
        cases: Array.from({ length: caseCount }, (_, index) => ({
          number: index + 1,
          visibility: index === 0 ? 'publico' : 'privado',
          passed: prints,
          timedOut: false,
          crashed: false,
          input: index === 0 ? (activity?.activity.examples[0]?.input ?? '') : null,
          expectedOutput: index === 0 ? (activity?.activity.examples[0]?.output ?? '') : null,
          actualOutput: index === 0 ? (prints ? 'saída do programa' : '') : null,
        })),
        scope: (activity?.forbidden ?? []).map((id) => ({
          structureId: id,
          rule: 'forbidden' as const,
          satisfied: !usesForbidden.includes(id),
          detail: usesForbidden.includes(id) ? 'Usada no código.' : 'Não aparece no código.',
        })),
      }
    }
    return structuredClone(stored.submission)
  }

  const submissionSummary = (stored: StoredSubmission): SubmissionSummary => {
    const { id, submittedAt, state, grade } = settle(stored)
    return { id, submittedAt, state, grade }
  }

  const theirs = (activityId: string, studentId: string) =>
    [...submissions.values()]
      .filter((s) => s.submission.activityId === activityId && s.studentId === studentId)
      .reverse()

  const best = (items: StoredSubmission[]): number | null => {
    const grades = items
      .map((item) => settle(item).grade)
      .filter((grade): grade is number => grade !== null)
    return grades.length > 0 ? Math.max(...grades) : null
  }

  const activitySummary = (stored: StoredActivity): ActivitySummary => {
    const me = account()
    const mine = teacher() ? [] : theirs(stored.activity.id, me.id)
    return {
      id: stored.activity.id,
      unitId: stored.activity.unitId,
      title: stored.activity.title,
      publishedAt: stored.activity.publishedAt,
      required: [...stored.activity.structures.required],
      practiced: teacher() ? null : practices.has(`${me.id}:${stored.activity.id}`),
      submissionCount: teacher()
        ? [...submissions.values()].filter((s) => s.submission.activityId === stored.activity.id)
            .length
        : mine.length,
      bestGrade: teacher() ? null : best(mine),
    }
  }

  const unitView = (unit: StoredUnit): Unit => ({
    id: unit.id,
    classroomId: unit.classroomId,
    classroomName: classrooms.get(unit.classroomId)?.name ?? '',
    sectionId: unit.sectionId,
    sectionTitle: sections.get(unit.sectionId)?.title ?? '',
    title: unit.title,
    description: unit.description,
    questions: [...activities.values()]
      .filter((item) => item.activity.unitId === unit.id)
      .sort((a, b) => a.position - b.position)
      .map(activitySummary),
  })

  const sectionView = (section: StoredSection): Section => {
    type Item = Section['items'][number]
    const entries: [number, Item][] = [
      ...[...units.values()]
        .filter((item) => item.sectionId === section.id)
        .map((item): [number, Item] => [item.position, { kind: 'lista', unit: unitView(item) }]),
      ...[...materials.values()]
        .filter((item) => item.material.sectionId === section.id)
        .map((item): [number, Item] => [
          item.position,
          { kind: 'material', material: structuredClone(item.material) },
        ]),
    ]
    return {
      id: section.id,
      title: section.title,
      description: section.description,
      items: entries.sort(([a], [b]) => a - b).map(([, item]) => item),
    }
  }

  const activityView = (stored: StoredActivity): Activity => {
    const me = account()
    const classroom = classrooms.get(stored.activity.classroomId)
    return {
      ...structuredClone(stored.activity),
      unitTitle: stored.activity.unitId ? (units.get(stored.activity.unitId)?.title ?? null) : null,
      practiced: teacher() ? null : practices.has(`${me.id}:${stored.activity.id}`),
      submissions: teacher() ? [] : theirs(stored.activity.id, me.id).map(submissionSummary),
      results: teacher()
        ? (classroom?.students ?? []).map((student) => {
            const items = theirs(stored.activity.id, student.id)
            const last = items[0] ? settle(items[0]) : null
            return {
              studentName: student.name,
              submissionCount: items.length,
              bestGrade: best(items),
              lastState: last?.state ?? null,
              lastSubmissionId: last?.id ?? null,
            }
          })
        : null,
    }
  }

  const detail = (classroom: StoredClassroom): ClassroomDetail => ({
    ...summary(classroom),
    sections: [...sections.values()]
      .filter((section) => section.classroomId === classroom.id)
      .map(sectionView),
    activities: [...activities.values()]
      .filter((stored) => stored.activity.classroomId === classroom.id)
      .reverse()
      .map(activitySummary),
    students: teacher()
      ? classroom.students.map(({ name, enrolledAt }) => ({ name, enrolledAt }))
      : null,
  })

  const createSection = (
    classroomId: string,
    title: string,
    description: string,
  ): StoredSection => {
    const section = { id: nextId('secao'), classroomId, title, description }
    sections.set(section.id, section)
    return section
  }

  const createUnit = (section: StoredSection, title: string, description: string): StoredUnit => {
    const unit = {
      id: nextId('lista'),
      classroomId: section.classroomId,
      sectionId: section.id,
      title,
      description,
      position: nextInSection(section.id),
    }
    units.set(unit.id, unit)
    return unit
  }

  const publish = (unit: StoredUnit, questionId: string, scopePenalty: number) => {
    const found = question(questionId)
    if (!found) throw notFound('Questão')
    if (found.status !== 'APROVADA') {
      throw new HttpError(409, 'Só questões aprovadas podem ser publicadas.')
    }
    const classroom = classrooms.get(unit.classroomId)
    const id = nextId('atividade')
    const stored: StoredActivity = {
      activity: {
        id,
        classroomId: unit.classroomId,
        classroomName: classroom?.name ?? '',
        unitId: unit.id,
        title: found.title,
        publishedAt: stamp(),
        statement: found.statement.text,
        inputDescription: found.statement.input,
        outputDescription: found.statement.output,
        examples: found.testCases
          .filter((testCase) => testCase.visibility === 'publico')
          .map((testCase) => ({ input: testCase.input, output: testCase.expectedOutput })),
        caseCount: found.testCases.length,
        structures: { required: found.structures.required, forbidden: found.structures.forbidden },
        scopePenalty,
      },
      position: nextQuestion(unit.id),
      forbidden: found.structures.forbidden,
    }
    activities.set(id, stored)
    return stored
  }

  const addMaterial = (
    section: StoredSection,
    fields: Pick<Material, 'title' | 'kind'> & Partial<Material>,
    url = '#',
  ): Material => {
    const material: Material = {
      id: nextId('material'),
      sectionId: section.id,
      url: null,
      body: '',
      fileName: null,
      contentType: null,
      size: null,
      createdAt: stamp(),
      ...fields,
    }
    materials.set(material.id, {
      material,
      classroomId: section.classroomId,
      position: nextInSection(section.id),
      url,
    })
    return structuredClone(material)
  }

  if (seed) {
    const classroom: StoredClassroom = {
      id: 'turma-demo',
      name: 'Algoritmos e Programação de Computadores — Turma A',
      teacherId: seed.teacher.id,
      teacherName: seed.teacher.name,
      joinCode: MOCK_JOIN_CODE,
      students: [{ id: seed.student.id, name: seed.student.name, enrolledAt: stamp() }],
    }
    classrooms.set(classroom.id, classroom)
    const week = createSection(
      classroom.id,
      'Semana 1 — Entrada, saída e decisões',
      'Leia os slides antes de começar a lista.',
    )
    addMaterial(week, {
      title: 'Slides — Aula 1',
      kind: 'link',
      url: 'https://example.edu/slides-aula-1',
      body: 'Os slides apresentados em aula.',
    })
    addMaterial(week, {
      title: 'Como enviar suas respostas',
      kind: 'texto',
      body: 'Leia da entrada padrão e escreva na saída padrão, exatamente como nos exemplos.',
    })
    const unit = createUnit(week, 'Lista 1', 'Vale a melhor nota de cada questão.')
    publish(unit, seed.questionId, 0.5)
    const loops = createSection(classroom.id, 'Semana 2 — Laços de repetição', '')
    createUnit(loops, 'Lista 2', '')
  }

  return {
    async list(options) {
      await wait(options?.signal)
      const me = account()
      return [...classrooms.values()]
        .filter((classroom) =>
          me.role === 'professor'
            ? classroom.teacherId === me.id
            : classroom.students.some((student) => student.id === me.id),
        )
        .reverse()
        .map(summary)
    },
    async get(id, options) {
      await wait(options?.signal)
      return detail(visible(id))
    },
    async create(name) {
      await wait()
      const me = account()
      if (me.role !== 'professor') throw forbidden()
      const id = nextId('turma')
      const classroom: StoredClassroom = {
        id,
        name,
        teacherId: me.id,
        teacherName: me.name,
        joinCode: `T${String(1000 + sequence)}X`,
        students: [],
      }
      classrooms.set(id, classroom)
      return detail(classroom)
    },
    async join(joinCode) {
      await wait()
      const me = account()
      if (me.role !== 'aluno') throw forbidden()
      const code = normalizeJoinCode(joinCode)
      const classroom = [...classrooms.values()].find((item) => item.joinCode === code)
      if (!classroom) throw notFound('Turma')
      if (!classroom.students.some((student) => student.id === me.id)) {
        classroom.students.push({ id: me.id, name: me.name, enrolledAt: stamp() })
      }
      return summary(classroom)
    },
    async createSection(classroomId, { title, description }) {
      await wait()
      if (!teacher()) throw forbidden()
      return sectionView(createSection(visible(classroomId).id, title, description))
    },
    async createUnit(sectionId, { title, description }) {
      await wait()
      if (!teacher()) throw forbidden()
      return unitView(createUnit(visibleSection(sectionId), title, description))
    },
    async unit(id, options) {
      await wait(options?.signal)
      return unitView(visibleUnit(id))
    },
    async publish(unitId, { questionId, scopePenalty }) {
      await wait()
      if (!teacher()) throw forbidden()
      return activityView(publish(visibleUnit(unitId), questionId, scopePenalty))
    },
    async addMaterial(sectionId, material) {
      await wait()
      if (!teacher()) throw forbidden()
      const section = visibleSection(sectionId)
      if (material.kind === 'link') {
        if (!/^https?:\/\//.test(material.url)) {
          throw new HttpError(422, 'O link precisa começar com http:// ou https://.')
        }
        return addMaterial(section, { ...material }, material.url)
      }
      return addMaterial(section, { ...material })
    },
    async uploadMaterial(sectionId, file, title) {
      await wait()
      if (!teacher()) throw forbidden()
      const url = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '#'
      return addMaterial(
        visibleSection(sectionId),
        {
          title: title || file.name,
          kind: 'arquivo',
          fileName: file.name,
          contentType: file.type || 'application/octet-stream',
          size: file.size,
        },
        url,
      )
    },
    async deleteMaterial(id) {
      await wait()
      if (!teacher()) throw forbidden()
      const stored = materials.get(id)
      if (!stored) throw notFound('Material')
      visible(stored.classroomId)
      materials.delete(id)
    },
    materialFileUrl(id) {
      return materials.get(id)?.url ?? '#'
    },
    async activity(id, options) {
      await wait(options?.signal)
      const stored = activities.get(id)
      if (!stored) throw notFound('Atividade')
      visible(stored.activity.classroomId)
      return activityView(stored)
    },
    async practice(activityId, answer) {
      await wait()
      const me = account()
      if (me.role !== 'aluno') throw forbidden()
      const stored = activities.get(activityId)
      if (!stored) throw notFound('Atividade')
      visible(stored.activity.classroomId)
      const example = stored.activity.examples[0]
      if (!example) throw new HttpError(422, 'A atividade não tem exemplo público.')
      const lines = (text: string) =>
        text
          .trim()
          .split('\n')
          .map((line) => line.split(/\s+/).filter(Boolean).join(' '))
          .join('\n')
      if (lines(answer) !== lines(example.output)) return { correct: false, firstTime: false }
      const key = `${me.id}:${activityId}`
      const firstTime = !practices.has(key)
      practices.add(key)
      return { correct: true, firstTime }
    },
    async submit(activityId, source) {
      await wait()
      const me = account()
      if (me.role !== 'aluno') throw forbidden()
      const stored = activities.get(activityId)
      if (!stored) throw notFound('Atividade')
      visible(stored.activity.classroomId)
      const submission: Submission = {
        id: nextId('envio'),
        activityId,
        studentName: me.name,
        submittedAt: stamp(),
        state: 'ENFILEIRADA',
        source,
        failureReason: null,
        compiled: null,
        compilerOutput: null,
        grade: null,
        functionalScore: null,
        scopePenaltyApplied: null,
        passedCount: null,
        caseCount: null,
        cases: [],
        scope: [],
      }
      submissions.set(submission.id, { submission, studentId: me.id, polls: 0 })
      return structuredClone(submission)
    },
    async submission(id, options) {
      await wait(options?.signal)
      const stored = submissions.get(id)
      if (!stored) throw notFound('Submissão')
      const activity = activities.get(stored.submission.activityId)
      if (activity) visible(activity.activity.classroomId)
      if (account().role === 'aluno' && stored.studentId !== account().id) {
        throw notFound('Submissão')
      }
      return settle(stored)
    },
  }
}
