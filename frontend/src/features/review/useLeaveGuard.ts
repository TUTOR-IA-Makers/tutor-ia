import { useEffect } from 'react'
import { useBlocker } from 'react-router'

/**
 * While `dirty`, leaving asks first: links and tabs through the router's
 * blocker, which the caller turns into a dialog; reload and closing the tab
 * through the browser's own prompt.
 */
export function useLeaveGuard(dirty: boolean) {
  const blocker = useBlocker(dirty)
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty])
  return blocker
}
