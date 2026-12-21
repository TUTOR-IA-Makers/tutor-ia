import { http, HttpResponse } from 'msw'
import { CSRF_HEADER, CSRF_HEADER_VALUE } from '@/lib/http'
import { server } from '@/test/server'
import { createHttpServices } from './createHttpServices'

const activity = {
  id: 'a-1',
  classroom_id: 'c-1',
  classroom_name: 'APC A',
  unit_id: 'l-1',
  unit_title: 'Lista 1',
  title: 'Soma',
  published_at: '2026-12-07T12:00:00+00:00',
  statement: 'Some dois números.',
  input_description: 'Dois inteiros.',
  output_description: 'A soma.',
  examples: [{ input: '1 2', output: '3' }],
  case_count: 4,
  structures: { required: ['if'], forbidden: ['for'] },
  mode: 'ESCOPO',
  scope_penalty: 0.5,
  practiced: false,
  submissions: [],
  results: null,
}

const submission = {
  id: 's-1',
  activity_id: 'a-1',
  student_name: 'Bia',
  submitted_at: '2026-12-07T12:01:00+00:00',
  state: 'AVALIADA',
  source: 'int main(void){}',
  failure_reason: null,
  compiled: true,
  compiler_output: '',
  grade: 5,
  functional_score: 1,
  scope_penalty_applied: 0.5,
  passed_count: 2,
  case_count: 2,
  cases: [
    {
      number: 1,
      visibility: 'publico',
      passed: true,
      timed_out: false,
      crashed: false,
      input: '1 2',
      expected_output: '3',
      actual_output: '3',
    },
    {
      number: 2,
      visibility: 'privado',
      passed: true,
      timed_out: false,
      crashed: false,
      input: null,
      expected_output: null,
      actual_output: null,
    },
  ],
  scope: [
    { structure_id: 'for', rule: 'forbidden', satisfied: false, detail: 'Usada na linha 3.' },
  ],
  grader_version: 'escopo-1',
}

const material = {
  id: 'm-1',
  section_id: 's-1',
  title: 'Slides',
  kind: 'arquivo',
  url: null,
  body: '',
  file_name: 'aula.pdf',
  content_type: 'application/pdf',
  size: 12,
  created_at: '2026-12-07T12:00:00+00:00',
}

const unit = {
  id: 'l-1',
  classroom_id: 'c-1',
  classroom_name: 'APC A',
  section_id: 's-1',
  section_title: 'Semana 1',
  title: 'Lista 1',
  description: '',
  questions: [
    {
      id: 'a-1',
      unit_id: 'l-1',
      title: 'Soma',
      published_at: '2026-12-07T12:00:00+00:00',
      required: ['matriz'],
      practiced: true,
      submission_count: 1,
      best_grade: 7.5,
    },
  ],
}

const section = {
  id: 's-1',
  title: 'Semana 1',
  description: '',
  items: [
    { kind: 'material', unit: null, material },
    { kind: 'lista', unit, material: null },
  ],
}

function capture() {
  const calls: {
    method: string
    path: string
    query: string
    body: unknown
    contentType: string | null
    csrf: string | null
  }[] = []
  server.use(
    http.all('*/api/v1/*', async ({ request }) => {
      const url = new URL(request.url)
      const contentType = request.headers.get('Content-Type')
      const text = await request.text()
      calls.push({
        method: request.method,
        path: url.pathname,
        query: url.search,
        body: text && contentType === 'application/json' ? (JSON.parse(text) as unknown) : text,
        contentType,
        csrf: request.headers.get(CSRF_HEADER),
      })
      if (url.pathname.endsWith('/materials/files')) {
        return HttpResponse.json(material, { status: 201 })
      }
      if (url.pathname === '/api/v1/units/l-1') return HttpResponse.json(unit)
      if (url.pathname.endsWith('/sections')) return HttpResponse.json(section, { status: 201 })
      if (url.pathname.endsWith('/activities')) return HttpResponse.json(activity, { status: 201 })
      if (url.pathname.endsWith('/submissions')) {
        return HttpResponse.json({ ...submission, state: 'ENFILEIRADA' }, { status: 202 })
      }
      if (url.pathname.startsWith('/api/v1/submissions/')) return HttpResponse.json(submission)
      return HttpResponse.json({}, { status: 404 })
    }),
  )
  return calls
}

describe('createHttpServices: sala de aula', () => {
  const services = createHttpServices()

  it('publica com o id da questão e a penalidade em snake_case', async () => {
    const calls = capture()
    const published = await services.classroom.publish('l-1', {
      questionId: 'q-9',
      scopePenalty: 0.25,
    })
    expect(calls[0]).toMatchObject({
      method: 'POST',
      path: '/api/v1/units/l-1/activities',
      body: { question_id: 'q-9', scope_penalty: 0.25 },
      csrf: CSRF_HEADER_VALUE,
    })
    expect(published.examples).toEqual([{ input: '1 2', output: '3' }])
    expect(published.results).toBeNull()
    expect(published.unitTitle).toBe('Lista 1')
  })

  it('lê a lista só com as questões, e a seção com materiais e listas na ordem', async () => {
    const calls = capture()
    const loaded = await services.classroom.unit('l-1')
    expect(loaded.questions[0]).toMatchObject({ unitId: 'l-1', bestGrade: 7.5 })
    expect(loaded.sectionTitle).toBe('Semana 1')

    const created = await services.classroom.createSection('c-1', {
      title: 'Semana 1',
      description: '',
    })
    expect(calls[1]).toMatchObject({ method: 'POST', path: '/api/v1/classes/c-1/sections' })
    expect(created.items.map((item) => item.kind)).toEqual(['material', 'lista'])
  })

  it('envia o arquivo cru no corpo, com nome e título na URL', async () => {
    const calls = capture()
    const file = new File(['%PDF-1.4'], 'aula 3.pdf', { type: 'application/pdf' })
    const uploaded = await services.classroom.uploadMaterial('s-1', file, 'Slides')
    expect(calls[0]).toMatchObject({
      method: 'POST',
      path: '/api/v1/sections/s-1/materials/files',
      body: '%PDF-1.4',
      contentType: 'application/pdf',
      csrf: CSRF_HEADER_VALUE,
    })
    expect(new URLSearchParams(calls[0]?.query).get('filename')).toBe('aula 3.pdf')
    expect(uploaded.fileName).toBe('aula.pdf')
    expect(services.classroom.materialFileUrl('m-1')).toBe('/api/v1/materials/m-1/file')
  })

  it('envia o código e lê a correção, com casos ocultos sem conteúdo', async () => {
    const calls = capture()
    const queued = await services.classroom.submit('a-1', 'int main(void){}')
    expect(queued.state).toBe('ENFILEIRADA')
    expect(calls[0]).toMatchObject({
      path: '/api/v1/activities/a-1/submissions',
      body: { source: 'int main(void){}' },
    })

    const graded = await services.classroom.submission('s-1')
    expect(graded.grade).toBe(5)
    expect(graded.scopePenaltyApplied).toBe(0.5)
    expect(graded.cases[1]).toMatchObject({ visibility: 'privado', input: null })
    expect(graded.scope[0]).toEqual({
      structureId: 'for',
      rule: 'forbidden',
      satisfied: false,
      detail: 'Usada na linha 3.',
    })
  })
})
