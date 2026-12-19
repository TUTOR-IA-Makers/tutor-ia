import {
  activityProgress,
  formatGrade,
  gradeTone,
  isPending,
  materialFileProblem,
  JOIN_CODE_PATTERN,
  normalizeJoinCode,
} from './classroom'
import { homePath } from './session'

describe('sala de aula', () => {
  it('só espera a correção enquanto o envio está na fila ou avaliando', () => {
    expect(isPending('ENFILEIRADA')).toBe(true)
    expect(isPending('AVALIANDO')).toBe(true)
    expect(isPending('AVALIADA')).toBe(false)
    expect(isPending('FALHA_INFRA')).toBe(false)
  })

  it('mostra a nota com vírgula e um traço quando não há nota', () => {
    expect(formatGrade(7.5)).toBe('7,5')
    expect(formatGrade(10)).toBe('10,0')
    expect(formatGrade(3.75)).toBe('3,75')
    expect(formatGrade(null)).toBe('—')
  })

  it('aceita o código da turma digitado em minúsculas e com espaços', () => {
    const code = normalizeJoinCode('  k7qm2p ')
    expect(code).toBe('K7QM2P')
    expect(JOIN_CODE_PATTERN.test(code)).toBe(true)
    expect(JOIN_CODE_PATTERN.test(normalizeJoinCode('k7 qm'))).toBe(false)
  })

  it('leva cada perfil para a sua tela inicial', () => {
    expect(homePath('professor')).toBe('/biblioteca')
    expect(homePath('aluno')).toBe('/inicio')
  })

  it('dá cor à nota: 7 ou mais aprova, de 5 a 7 alerta, abaixo reprova', () => {
    expect(gradeTone(10)).toBe('success')
    expect(gradeTone(7)).toBe('success')
    expect(gradeTone(6.9)).toBe('warning')
    expect(gradeTone(5)).toBe('warning')
    expect(gradeTone(0)).toBe('danger')
  })

  it('diz onde o aluno está na atividade', () => {
    const base = {
      id: 'a',
      unitId: 'l',
      title: 'A',
      publishedAt: '2026-12-07T12:00:00Z',
      required: [],
      practiced: false,
    }
    expect(activityProgress({ ...base, submissionCount: 0, bestGrade: null })).toBe('nova')
    expect(activityProgress({ ...base, submissionCount: 2, bestGrade: null })).toBe('aguardando')
    expect(activityProgress({ ...base, submissionCount: 2, bestGrade: 0 })).toBe('avaliada')
  })

  it('recusa um arquivo de tipo não aceito, vazio ou grande demais', () => {
    expect(materialFileProblem('aula.pdf', 10)).toBeUndefined()
    expect(materialFileProblem('AULA.PPTX', 10)).toBeUndefined()
    expect(materialFileProblem('pagina.html', 10)).toMatch(/não é aceito/)
    expect(materialFileProblem('aula.pdf', 0)).toMatch(/vazio/)
    expect(materialFileProblem('aula.pdf', 30 * 1024 * 1024)).toMatch(/limite/)
  })
})
