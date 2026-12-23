import { createTestServices } from '@/test/render'
import { MOCK_JOIN_CODE } from './createMockClassroom'
import { MOCK_ACCOUNT, MOCK_STUDENT_ACCOUNT } from './fixtures'

describe('mock da sala de aula', () => {
  it('a aluna de demonstração vê a turma e é corrigida depois de uma consulta', async () => {
    const { session, classroom } = createTestServices()
    await session.login(MOCK_STUDENT_ACCOUNT)
    expect((await session.currentTeacher()).role).toBe('aluno')

    const [turma] = await classroom.list()
    expect(turma?.joinCode).toBeNull()
    const detail = await classroom.get(turma?.id ?? '')
    const activityId = detail.activities[0]?.id ?? ''

    const queued = await classroom.submit(activityId, 'int main(void){ printf("9"); }')
    expect((await classroom.submission(queued.id)).state).toBe('ENFILEIRADA')
    const graded = await classroom.submission(queued.id)
    expect(graded.state).toBe('AVALIADA')
    expect(graded.grade).toBe(10)
  })

  it('a professora não envia código, e a aluna não cria turma', async () => {
    const { session, classroom } = createTestServices()
    await session.login(MOCK_ACCOUNT)
    const [turma] = await classroom.list()
    expect(turma?.joinCode).toBe(MOCK_JOIN_CODE)
    const activityId = (await classroom.get(turma?.id ?? '')).activities[0]?.id ?? ''
    await expect(classroom.submit(activityId, 'x')).rejects.toMatchObject({ status: 403 })

    await session.login(MOCK_STUDENT_ACCOUNT)
    await expect(classroom.create('Minha turma')).rejects.toMatchObject({ status: 403 })
  })

  it('cadastra uma aluna com o código da turma e a matricula', async () => {
    const { session, classroom } = createTestServices()
    await session.register({
      name: 'Duda',
      email: 'duda@exemplo.com',
      password: 'algoritmos-em-c',
      inviteCode: MOCK_JOIN_CODE,
      role: 'aluno',
    })
    expect((await classroom.list()).map((item) => item.name)).toHaveLength(1)
  })

  it('a turma de demonstração tem uma seção com slides, texto e uma lista', async () => {
    const { session, classroom } = createTestServices()
    await session.login(MOCK_STUDENT_ACCOUNT)
    const [turma] = await classroom.list()
    const detail = await classroom.get(turma?.id ?? '')
    const [first] = detail.sections
    expect(first?.items.map((item) => item.kind)).toEqual(['material', 'material', 'lista'])
    const list = first?.items[2]
    expect(list?.kind === 'lista' ? list.unit.questions : []).toHaveLength(1)
    await expect(
      classroom.createSection(detail.id, { title: 'x', description: '' }),
    ).rejects.toMatchObject({ status: 403 })
  })

  it('a professora cria uma seção com um link, um arquivo e uma lista', async () => {
    const { session, classroom } = createTestServices()
    await session.login(MOCK_ACCOUNT)
    const [turma] = await classroom.list()
    const section = await classroom.createSection(turma?.id ?? '', {
      title: 'Semana 3',
      description: '',
    })
    await classroom.addMaterial(section.id, {
      kind: 'link',
      title: 'Vídeo',
      url: 'https://example.edu/v',
      body: '',
    })
    await classroom.uploadMaterial(section.id, new File(['x'], 'aula.pdf'), '')
    const unit = await classroom.createUnit(section.id, { title: 'Lista 3', description: '' })
    expect(unit.sectionTitle).toBe('Semana 3')
    const detail = await classroom.get(turma?.id ?? '')
    const loaded = detail.sections.find((item) => item.id === section.id)
    expect(
      loaded?.items.map((item) =>
        item.kind === 'material' ? item.material.title : item.unit.title,
      ),
    ).toEqual(['Vídeo', 'aula.pdf', 'Lista 3'])
    await expect(
      classroom.addMaterial(section.id, { kind: 'link', title: 'x', url: 'ftp://x', body: '' }),
    ).rejects.toMatchObject({ status: 422 })
  })
})
