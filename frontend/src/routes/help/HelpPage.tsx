import { LinkButton, PageHeader, Panel } from '@/components/ui'
import { QUESTION_STATUSES } from '@/domain'
import { MoodleImportSteps } from '@/features/library'
import { QuestionStatusBadge } from '@/features/questions'
import { useDocumentTitle } from '@/lib/dom'
import styles from './HelpPage.module.css'

const STATUS_MEANING: Record<(typeof QUESTION_STATUSES)[number], string> = {
  GERANDO: 'O Milani está escrevendo e verificando a questão. Você pode navegar enquanto isso.',
  GERADA: 'A questão passou na verificação técnica e espera a sua revisão.',
  FALHOU_VERIFICACAO: 'A solução não respeitou o que foi pedido. Veja o motivo e gere de novo.',
  APROVADA: 'Você aprovou a questão. Ela pode ser exportada em XML para o Moodle ou em PDF.',
  REJEITADA: 'Você rejeitou a questão. Ela não entra na exportação.',
}

const GLOSSARY = [
  {
    term: 'Código',
    value:
      'Identificador da questão. Na biblioteca aparece encurtado; passe o mouse para ver inteiro.',
  },
  { term: 'Conteúdo', value: 'Assunto de programação da questão, como condicionais ou vetores.' },
  {
    term: 'Dificuldade',
    value: 'Um rating no estilo Codeforces, de 500 a 3500, de Muito fácil a Muito difícil.',
  },
  { term: 'Caso de teste', value: 'Entrada e saída esperada usadas na correção automática.' },
  {
    term: 'Estruturas em C',
    value: 'Construções da linguagem obrigatórias ou proibidas.',
  },
]

export function HelpPage() {
  useDocumentTitle('Ajuda')
  return (
    <div className={styles.page}>
      <PageHeader title="Ajuda" />
      <div className={styles.grid}>
        <Panel title="Como gerar uma questão">
          <ol className={styles.steps}>
            <li>
              Na biblioteca, clique em Gerar questão e escolha o conteúdo, a dificuldade, a
              quantidade de casos de teste e as estruturas obrigatórias e proibidas.
            </li>
            <li>Acompanhe as cinco etapas. A geração continua enquanto você navega.</li>
            <li>
              Revise o enunciado e a solução. Na aba Casos de teste, Executar casos roda a solução
              de novo. Aprove, rejeite ou exclua.
            </li>
            <li>
              Na biblioteca, use Selecionar para marcar questões. As aprovadas viram XML para o
              Moodle ou PDF para imprimir; as demais podem ser excluídas.
            </li>
          </ol>
          <LinkButton to="/gerar" variant="primary">
            Gerar questão
          </LinkButton>
        </Panel>
        <Panel title="Estados da questão">
          <ul className={styles.statuses}>
            {QUESTION_STATUSES.map((status) => (
              <li key={status}>
                <QuestionStatusBadge status={status} />
                <span>{STATUS_MEANING[status]}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Como importar no Moodle">
          <MoodleImportSteps />
        </Panel>
        <Panel title="Glossário">
          <dl className={styles.glossary}>
            {GLOSSARY.map(({ term, value }) => (
              <div key={term}>
                <dt>{term}</dt> <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </div>
  )
}
