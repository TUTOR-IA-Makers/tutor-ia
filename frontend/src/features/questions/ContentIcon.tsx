import {
  BookOpen,
  Brackets,
  CornerDownRight,
  Grid3x3,
  IterationCcw,
  Layers,
  Repeat,
  Split,
  SquareFunction,
  SquareTerminal,
  Type,
  type LucideIcon,
} from 'lucide-react'
import { Icon, type IconSize } from '@/components/ui'

const CONTENT_ICONS: Record<string, LucideIcon> = {
  'entrada-saida': SquareTerminal,
  condicionais: Split,
  repeticao: Repeat,
  vetores: Brackets,
  matrizes: Grid3x3,
  strings: Type,
  funcoes: SquareFunction,
  ponteiros: CornerDownRight,
  structs: Layers,
  recursao: IterationCcw,
}

export interface ContentIconProps {
  contentId: string
  size?: IconSize
  className?: string | undefined
}

export function ContentIcon({ contentId, size = 'sm', className }: ContentIconProps) {
  return <Icon icon={CONTENT_ICONS[contentId] ?? BookOpen} size={size} className={className} />
}
