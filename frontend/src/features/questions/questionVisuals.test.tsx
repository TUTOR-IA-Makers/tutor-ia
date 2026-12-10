import { render, screen } from '@testing-library/react'
import { CONTENTS, QUESTION_STATUSES, STATUS } from '@/domain'
import { ContentIcon } from './ContentIcon'
import { DifficultyMeter } from './DifficultyMeter'
import { QuestionStatusIcon } from './QuestionStatusIcon'

describe('QuestionStatusIcon', () => {
  it.each(QUESTION_STATUSES)('dá nome acessível ao status %s', (status) => {
    render(<QuestionStatusIcon status={status} />)
    expect(screen.getByRole('img', { name: STATUS[status].label })).toBeInTheDocument()
  })

  it('usa só três cores: verde, âmbar e vermelho', () => {
    const tones = QUESTION_STATUSES.map((status) => {
      render(<QuestionStatusIcon status={status} />)
      return ['success', 'warning', 'danger'].find((tone) =>
        screen.getByRole('img', { name: STATUS[status].label }).classList.contains(tone),
      )
    })
    expect(new Set(tones)).toEqual(new Set(['danger', 'success', 'warning']))
  })
})

describe('DifficultyMeter', () => {
  it('mostra a faixa, o rating e acende as barras até a faixa', () => {
    const { container } = render(<DifficultyMeter rating={1300} />)
    expect(screen.getByText('Fácil')).toBeInTheDocument()
    expect(screen.getByText('1300')).toBeInTheDocument()
    expect(container.querySelectorAll('[data-on="true"]')).toHaveLength(2)
    expect(container.firstElementChild).toHaveClass('easy')
  })

  it('agrupa as cinco faixas em três cores', () => {
    const group = (rating: number) => {
      const meter = render(<DifficultyMeter rating={rating} />).container.firstElementChild
      return ['easy', 'medium', 'hard'].find((tone) => meter?.classList.contains(tone))
    }
    expect([group(600), group(1300), group(1600), group(2100), group(3000)]).toEqual([
      'easy',
      'easy',
      'medium',
      'hard',
      'hard',
    ])
  })

  it('pode esconder o número', () => {
    render(<DifficultyMeter rating={1300} showRating={false} />)
    expect(screen.queryByText('1300')).not.toBeInTheDocument()
  })
})

describe('ContentIcon', () => {
  it.each(CONTENTS.map((content) => content.id))('tem ícone para %s', (id) => {
    const { container } = render(<ContentIcon contentId={id} />)
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('cai num ícone genérico para conteúdo desconhecido', () => {
    const { container } = render(<ContentIcon contentId="desconhecido" />)
    expect(container.querySelector('svg')).toBeInTheDocument()
  })
})
