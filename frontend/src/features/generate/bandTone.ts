import type { DifficultyBandId } from '@/domain'

export type BandTone = 'easy' | 'medium' | 'hard'

export const BAND_TONE: Record<DifficultyBandId, BandTone> = {
  'muito-facil': 'easy',
  facil: 'easy',
  medio: 'medium',
  dificil: 'hard',
  'muito-dificil': 'hard',
}
