import { contentById, contentLabel } from './contents'
import { isQuestionStatus, passedCount, withTestCaseExamples, type TestCase } from './question'

describe('question', () => {
  it('reconhece estados válidos', () => {
    expect(isQuestionStatus('APROVADA')).toBe(true)
    expect(isQuestionStatus('PUBLICADA')).toBe(false)
    expect(isQuestionStatus(1)).toBe(false)
  })

  it('conta só os casos que passaram', () => {
    const base = { id: 'c', input: '', expectedOutput: '', actualOutput: null }
    expect(
      passedCount([
        { ...base, passed: true },
        { ...base, passed: false },
        { ...base, passed: null },
      ]),
    ).toBe(1)
  })

  it('traduz o conteúdo para o rótulo curto', () => {
    expect(contentLabel('condicionais')).toBe('Condicionais')
    expect(contentLabel('inexistente')).toBe('inexistente')
    expect(contentById('vetores')?.label).toBe('Vetores')
  })

  describe('withTestCaseExamples', () => {
    const statement = { text: 't', input: 'Um inteiro.', output: 'O dobro.', example: null }
    const testCase = (n: number): TestCase => ({
      id: String(n),
      input: `in ${String(n)}`,
      expectedOutput: `out ${String(n)}`,
      actualOutput: null,
      passed: null,
    })

    it('preenche entrada e saída com os dois primeiros casos, na ordem', () => {
      expect(withTestCaseExamples(statement, [testCase(1), testCase(2), testCase(3)])).toEqual({
        ...statement,
        input: 'in 1\n\nin 2',
        output: 'out 1\n\nout 2',
      })
    })

    it('usa um só quando só há um caso', () => {
      expect(withTestCaseExamples(statement, [testCase(1)])).toMatchObject({
        input: 'in 1',
        output: 'out 1',
      })
    })

    it('deixa o enunciado como está quando não há casos', () => {
      expect(withTestCaseExamples(statement, [])).toBe(statement)
    })
  })
})
