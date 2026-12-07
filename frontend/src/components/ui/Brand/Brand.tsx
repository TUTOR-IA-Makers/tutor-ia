import logo from '@/assets/brand/logo.svg'
import logoMono from '@/assets/brand/logo-mono.svg'
import { cx } from '@/lib/cx'
import styles from './Brand.module.css'

export const BRAND_NAME = 'Milani'
export const BRAND_TAGLINE = 'Tecnologia para quem ensina'

export interface BrandProps {
  /** `color` on white or the page grey; `white` on the blue bands (the teal fails contrast there). */
  tone?: 'color' | 'white'
  /** The full signature, with the tagline centred under the name. Only where there is room. */
  tagline?: boolean
  size?: 'md' | 'lg'
  /** On the narrowest phones keep only the symbol; the name stays for screen readers. */
  compact?: boolean
  className?: string | undefined
}

/**
 * The Milani signature from the visual identity: the open-book symbol, the name
 * and, optionally, "Tecnologia para quem ensina" centred under the name. One
 * component, so the mark looks the same in the header, the footer and the bands.
 * Decorative to assistive technology when it sits inside a link that names it.
 */
export function Brand({
  tone = 'color',
  tagline = false,
  size = 'md',
  compact = false,
  className,
}: BrandProps) {
  return (
    <span
      className={cx(
        styles.brand,
        styles[tone],
        styles[size],
        tagline && styles.signature,
        compact && styles.compact,
        className,
      )}
    >
      <img
        src={tone === 'white' ? logoMono : logo}
        alt=""
        width={38}
        height={24}
        className={styles.symbol}
      />
      <span className={styles.words}>
        <span className={styles.name}>{BRAND_NAME}</span>
        {tagline && <span className={styles.tagline}>{BRAND_TAGLINE}</span>}
      </span>
    </span>
  )
}
