import { Link, matchPath, useLocation } from 'react-router'
import { Brand } from '@/components/ui'
import { homePath } from '@/domain'
import { UserMenu, useCurrentTeacher } from '@/features/session'
import { cx } from '@/lib/cx'
import { navItemsFor } from './navItems'
import styles from './Navbar.module.css'

type Current = 'page' | 'true' | undefined

function currentOf(pathname: string, to: string, section: readonly string[]): Current {
  if (matchPath({ path: to, end: true }, pathname)) return 'page'
  return section.some((path) => matchPath({ path, end: false }, pathname)) ? 'true' : undefined
}

export function Navbar() {
  // The links depend on the role, so they wait for the session: a student
  // never sees the teacher's links flash by.
  const { data: account } = useCurrentTeacher()
  const { pathname } = useLocation()
  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Link to={account ? homePath(account.role) : '/'} className={styles.brand}>
          <Brand tone="white" />
        </Link>
        <span className={styles.divider} aria-hidden="true" />
        <nav aria-label="Principal" className={styles.nav} hidden={!account}>
          <ul className={styles.list}>
            {(account ? navItemsFor(account.role) : []).map((item) => {
              const current = currentOf(pathname, item.to, item.section)
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    aria-current={current}
                    className={cx(styles.link, current && styles.active)}
                  >
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
        <div className={styles.user}>
          <UserMenu />
        </div>
      </div>
    </header>
  )
}
