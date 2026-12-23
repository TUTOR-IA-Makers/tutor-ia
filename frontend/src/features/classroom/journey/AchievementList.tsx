import { CodeXml, Grid3x3, type LucideIcon } from 'lucide-react'
import { Icon } from '@/components/ui'
import type { Achievement } from '@/domain'
import { cx } from '@/lib/cx'
import styles from './Journey.module.css'

const ICONS: Record<Achievement['id'], LucideIcon> = {
  'primeiro-envio': CodeXml,
  'leitura-matrizes': Grid3x3,
}

/** Personal, quiet feedback: what was done, or the next small step. */
export function AchievementList({ achievements }: { achievements: readonly Achievement[] }) {
  return (
    <ul className={styles.achievements}>
      {achievements.map((achievement) => (
        <li key={achievement.id} className={styles.achievement}>
          <span
            className={cx(styles.medal, achievement.done && styles.medalDone)}
            aria-hidden="true"
          >
            <Icon icon={ICONS[achievement.id]} size="md" />
          </span>
          <div>
            <p className={styles.achievementTitle}>
              {achievement.title}
              <span className="visually-hidden">
                {achievement.done ? ' (conquistada)' : ' (em aberto)'}
              </span>
            </p>
            <p className={styles.muted}>{achievement.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}
