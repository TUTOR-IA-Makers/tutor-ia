import type { LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes, Ref } from 'react'
import { cx } from '@/lib/cx'
import { Icon } from '../Icon'
import { Spinner } from '../Spinner'
import styles from './Button.module.css'
import { buttonClassName, type ButtonSize, type ButtonVariant } from './buttonClassName'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  ref?: Ref<HTMLButtonElement>
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: LucideIcon
  iconPosition?: 'start' | 'end'
  isLoading?: boolean
  block?: boolean
}

export function Button({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  icon,
  iconPosition = 'start',
  isLoading = false,
  block = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  const glyph = icon ? <Icon icon={icon} size={size === 'lg' ? 'md' : 'sm'} /> : null
  return (
    <button
      type={type}
      // Without a label the padding would squeeze the icon to nothing: the button goes square.
      className={cx(buttonClassName(variant, size, className, block), !children && styles.iconOnly)}
      // isLoading comes first so an explicit disabled={false} cannot re-enable a pending button.
      disabled={isLoading || disabled}
      aria-busy={isLoading || undefined}
      {...props}
    >
      {isLoading ? <Spinner size="sm" /> : iconPosition === 'start' && glyph}
      {children}
      {!isLoading && iconPosition === 'end' && glyph}
    </button>
  )
}
