import { DescriptionList, PageHeader, Panel } from '@/components/ui'
import { useDocumentTitle } from '@/lib/dom'
import styles from './PrivacyPage.module.css'

// Every sentence here must be true of the code (AGENTS.md rule 5). If a
// retention period, a recipient or a field changes, this page changes with it.
const STORED = [
  {
    term: 'Conta',
    value: 'Nome, e-mail e a senha guardada só como resumo (scrypt), nunca em texto.',
  },
  {
    term: 'Turmas',
    value: 'Em quais turmas você está e quando entrou. O professor da turma vê o seu nome.',
  },
  {
    term: 'Envios',
    value:
      'O código que você envia, quando enviou, a nota e o resultado de cada caso de teste. Só você e o professor da turma veem.',
  },
]

export function PrivacyPage() {
  useDocumentTitle('Privacidade')
  return (
    <div className={styles.page}>
      <PageHeader title="Privacidade" description="O que o Milani guarda sobre você, e por quê." />
      <Panel title="O que guardamos">
        <DescriptionList items={STORED} />
      </Panel>
      <Panel title="Como a nota é calculada">
        <p>
          A nota vem de compilar e executar o seu código nos casos de teste da atividade e de
          verificar as estruturas em C que você usou. Nenhum modelo de inteligência artificial
          participa da nota, e o seu código não é enviado a nenhum provedor de IA.
        </p>
      </Panel>
      <Panel title="Por quanto tempo">
        <p>
          Os envios são apagados automaticamente depois de um ano. A conta e as turmas ficam até
          serem removidas. Ainda não há um botão para apagar a conta: para isso, fale com a equipe
          do projeto.
        </p>
      </Panel>
    </div>
  )
}
