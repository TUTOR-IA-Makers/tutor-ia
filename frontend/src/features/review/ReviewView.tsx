import { PageHeader, Tab, TabList, TabPanel, Tabs } from '@/components/ui'
import {
  can,
  contentLabel,
  filtersToParams,
  EMPTY_FILTERS,
  hasStructureRules,
  withTestCaseExamples,
  type Question,
} from '@/domain'
import { useUpdateStatement } from '@/features/questions'
import { ConstraintsList } from './ConstraintsList'
import { ReviewSidebar } from './ReviewSidebar'
import { SolutionSection } from './SolutionSection'
import { StatementSection } from './StatementSection'
import { TestCasesTable } from './TestCasesTable'
import { useReviewTab } from './useReviewTab'
import styles from './ReviewView.module.css'

export interface ReviewViewProps {
  question: Question
}

export function ReviewView({ question }: ReviewViewProps) {
  const { tab, select } = useReviewTab()
  const updateStatement = useUpdateStatement(question.id)
  const hasRules = hasStructureRules(question.structures)

  return (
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
                  statement={withTestCaseExamples(question.statement, question.testCases)}
                  editable={can(question.status, 'edit')}
                  saving={updateStatement.isPending}
                  onSave={(statement, onSaved) => {
                    updateStatement.mutate(statement, { onSuccess: onSaved })
                  }}
                />
                <SolutionSection question={question} />
              </div>
            </TabPanel>
            <TabPanel value="testes">
              <div className={styles.stack}>
                <TestCasesTable testCases={question.testCases} />
                {hasRules && (
                  <ConstraintsList structures={question.structures} checks={question.constraints} />
                )}
              </div>
            </TabPanel>
          </Tabs>
        </div>
        <ReviewSidebar question={question} />
      </div>
    </div>
  )
}
