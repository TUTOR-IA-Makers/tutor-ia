import { FileX, Printer } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router'
import {
  BackLink,
  BRAND_NAME,
  BRAND_TAGLINE,
  Button,
  EmptyState,
  LoadingState,
} from '@/components/ui'
import { idsFromSearch, PrintSheet } from '@/features/print'
import { useQuestions } from '@/features/questions'
import { RequestErrorState } from '@/features/session'
import { useDocumentTitle } from '@/lib/dom'
import styles from './PrintPage.module.css'

/** Resolves once web fonts and every image on the page are ready to paint. */
async function untilRendered(): Promise<void> {
  // jsdom has no FontFaceSet, and an image that fails must not block printing.
  await (document.fonts as FontFaceSet | undefined)?.ready
  await Promise.all(
    Array.from(document.images)
      .filter((image) => !image.complete)
      // Through then(), so a browser without decode() is a rejection, not a throw.
      .map((image) =>
        Promise.resolve()
          .then(() => image.decode())
          .catch(() => undefined),
      ),
  )
  await new Promise((resolve) => requestAnimationFrame(resolve))
}

/**
 * The library's "Exportar PDF": the selected questions laid out for paper. The
 * browser's own print dialog makes the PDF ("Salvar como PDF"), so no PDF
 * library ships to the client. It opens by itself once everything has loaded.
 */
export function PrintPage() {
  // The document title is the PDF's default file name.
  useDocumentTitle('Lista de exercícios')
  const [search] = useSearchParams()
  const ids = idsFromSearch(search)
  const results = useQuestions(ids)
  const failed = results.find((result) => result.isError)
  const ready = results.length > 0 && results.every((result) => result.isSuccess)
  const printed = useRef(false)

  useEffect(() => {
    if (!ready || printed.current) return
    printed.current = true
    // Printing before the fonts and the logo have loaded prints fallbacks and
    // an empty box where the symbol should be.
    void untilRendered().then(() => {
      window.print()
    })
  }, [ready])

  return (
    <div className={styles.page}>
      <div className={styles.toolbar}>
        <BackLink to="/biblioteca">Voltar à biblioteca</BackLink>
        <Button
          variant="primary"
          icon={Printer}
          disabled={!ready}
          onClick={() => {
            window.print()
          }}
        >
          Imprimir ou salvar em PDF
        </Button>
      </div>
      {ids.length === 0 ? (
        <EmptyState
          icon={FileX}
          title="Nenhuma questão para imprimir"
          description="Selecione questões aprovadas na biblioteca e escolha Exportar PDF."
        />
      ) : failed ? (
        <RequestErrorState
          error={failed.error}
          onRetry={() => {
            for (const result of results) if (result.isError) void result.refetch()
          }}
        />
      ) : !ready ? (
        <LoadingState label="Preparando a lista de exercícios" />
      ) : (
        <>
          <table className={styles.frame}>
            <thead>
              <tr>
                <td>
                  <div className={styles.pageTop} />
                </td>
              </tr>
            </thead>
            <tfoot>
              <tr>
                <td>
                  <div className={styles.pageBottom} />
                </td>
              </tr>
            </tfoot>
            <tbody>
              <tr>
                <td>
                  <PrintSheet questions={results.map((result) => result.data)} />
                </td>
              </tr>
            </tbody>
          </table>
          <p className={styles.pageFooter} aria-hidden="true">
            {BRAND_NAME} · {BRAND_TAGLINE}
          </p>
        </>
      )}
    </div>
  )
}
