import { MOODLE_GUIDE_URL } from '@/features/landing/links'
import { MOODLE_IMPORT_STEPS } from './moodleImport'
import styles from './MoodleImportSteps.module.css'

export function MoodleImportSteps() {
  return (
    <div className={styles.import}>
      <ol className={styles.steps}>
        {MOODLE_IMPORT_STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <a href={MOODLE_GUIDE_URL} className={styles.guide}>
        Guia de importação completo
      </a>
    </div>
  )
}
