import { TriangleAlert } from 'lucide-react'
import { useCallback, useState, type ReactNode } from 'react'
import { Button, Dialog } from '@/components/ui'
import { UnsavedChangesContext, type ReportUnsaved } from './unsavedChanges'
import { useLeaveGuard } from './useLeaveGuard'

// One guard for the whole screen: a router holds a single blocker, and the
// statement, the solution and a test case can each be mid-edit.
export function UnsavedChangesGuard({ children }: { children: ReactNode }) {
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(() => new Set())
  const report = useCallback<ReportUnsaved>((key, isUnsaved) => {
    setUnsaved((current) => {
      if (current.has(key) === isUnsaved) return current
      const next = new Set(current)
      if (isUnsaved) next.add(key)
      else next.delete(key)
      return next
    })
  }, [])
  const leave = useLeaveGuard(unsaved.size > 0)

  return (
    <UnsavedChangesContext.Provider value={report}>
      {children}
      <Dialog
        open={leave.state === 'blocked'}
        onClose={() => leave.reset?.()}
        icon={TriangleAlert}
        title="Descartar as alterações?"
        description="Você editou a questão e ainda não salvou."
        footer={
          <>
            <Button onClick={() => leave.reset?.()}>Continuar editando</Button>
            <Button variant="danger" onClick={() => leave.proceed?.()}>
              Descartar e sair
            </Button>
          </>
        }
      />
    </UnsavedChangesContext.Provider>
  )
}
