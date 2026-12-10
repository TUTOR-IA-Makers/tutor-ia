import { Link, matchPath, useLocation } from 'react-router'
import logo from '@/assets/brand/logo-mono.svg'
import { UserMenu } from '@/features/session'
import { cx } from '@/lib/cx'
import { NAV_ITEMS } from './navItems'
import styles from './Navbar.module.css'

type Current = 'page' | 'true' | undefined

function currentOf(pathname: string, to: string, section: readonly string[]): Current {
  if (matchPath({ path: to, end: true }, pathname)) return 'page'
  return section.some((path) => matchPath({ path, end: false }, pathname)) ? 'true' : undefined
}

export function Navbar() {
  const { pathname } = useLocation()
  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Link to="/biblioteca" className={styles.brand}>
          <img src={logo} alt="" width={38} height={24} className={styles.logo} />
          <span>Milani</span>
        </Link>
        <span className={styles.divider} aria-hidden="true" />
        <nav aria-label="Principal" className={styles.nav}>
          <ul className={styles.list}>
            {NAV_ITEMS.map((item) => {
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
