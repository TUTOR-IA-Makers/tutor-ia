import { createContext, useContext, useEffect } from 'react'

export type ReportUnsaved = (key: string, unsaved: boolean) => void

export const UnsavedChangesContext = createContext<ReportUnsaved>(() => undefined)

/** Marks `key` as holding edits not saved yet, so leaving the question asks first. */
export function useUnsavedChanges(key: string, unsaved: boolean) {
  const report = useContext(UnsavedChangesContext)
  useEffect(() => {
    report(key, unsaved)
    return () => {
      report(key, false)
    }
  }, [report, key, unsaved])
}
