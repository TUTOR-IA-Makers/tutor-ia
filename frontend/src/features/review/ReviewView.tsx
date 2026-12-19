import { PageHeader, Tab, TabList, TabPanel, Tabs } from '@/components/ui'
import {
  can,
  contentLabel,
  filtersToParams,
  EMPTY_FILTERS,
  hasStructureRules,
  type Question,
} from '@/domain'
import { useStructureCatalog } from '@/features/generate'
import { useUpdateStatement } from '@/features/questions'
import { ConstraintsList } from './ConstraintsList'
import { ReviewSidebar } from './ReviewSidebar'
import { SolutionSection } from './SolutionSection'
import { StatementSection } from './StatementSection'
import { TestCasesTable } from './TestCasesTable'
import { UnsavedChangesGuard } from './UnsavedChangesGuard'
import { useReviewTab } from './useReviewTab'
import styles from './ReviewView.module.css'

export interface ReviewViewProps {
  question: Question
}

export function ReviewView({ question }: ReviewViewProps) {
  const { tab, select } = useReviewTab()
  const updateStatement = useUpdateStatement(question.id)
  // The backend's labels ("função", "passagem por referência"); until they load,
  // or if the catalog fails, the list shows the ids.
  const catalog = useStructureCatalog()
  const labels = Object.fromEntries((catalog.data ?? []).map(({ id, label }) => [id, label]))
  // Older questions carry no rules, but the backend may still have checked the
  // default prohibitions; show the section when either exists.
  const hasRules = hasStructureRules(question.structures) || question.constraints.length > 0
  const editable = can(question.status, 'edit')

  return (
    <UnsavedChangesGuard>
      <div className={styles.page}>
        <PageHeader
          crumbs={[
            { label: 'Biblioteca', to: '/biblioteca' },
            {
              label: contentLabel(question.contentId),
              to: `/biblioteca?${filtersToParams({ ...EMPTY_FILTERS, contentIds: [question.contentId] }).toString()}`,
            },
            { label: question.title },
          ]}
          title={question.title}
        />
        <div className={styles.layout}>
          <div className={styles.main}>
            <Tabs value={tab} onChange={select}>
              <TabList label="Seções da questão">
                <Tab value="enunciado">Enunciado e solução</Tab>
                <Tab value="testes" badge={question.testCases.length}>
                  Casos de teste
                </Tab>
              </TabList>
              <TabPanel value="enunciado">
                <div className={styles.stack}>
                  <StatementSection
                    statement={question.statement}
                    testCases={question.testCases}
                    editable={editable}
                    saving={updateStatement.isPending}
                    onSave={(statement, onSaved) => {
                      updateStatement.mutate(statement, { onSuccess: onSaved })
                    }}
                  />
                  <SolutionSection question={question} editable={editable} />
                </div>
              </TabPanel>
              <TabPanel value="testes">
                <div className={styles.stack}>
                  <TestCasesTable
                    questionId={question.id}
                    testCases={question.testCases}
                    editable={editable}
                  />
                  {hasRules && (
                    <ConstraintsList
                      structures={question.structures}
                      checks={question.constraints}
                      labels={labels}
                    />
                  )}
                </div>
              </TabPanel>
            </Tabs>
          </div>
          <ReviewSidebar question={question} />
        </div>
      </div>
    </UnsavedChangesGuard>
  )
}
