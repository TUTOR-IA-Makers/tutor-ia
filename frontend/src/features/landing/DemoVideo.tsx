import { Disclosure } from '@/components/ui'
import { SectionHeader } from './SectionHeader'
import styles from './DemoVideo.module.css'

// Recorded from the app with the mock data by scripts/record-demo.sh (#77).
const VIDEO = '/demo/milani-demo.webm'
const POSTER = '/demo/milani-demo.jpg'

// The video has no sound, so this is its text alternative (WCAG 1.2.1): what
// happens on screen, in order. Keep it in step with tests/demo/teacher-flow.demo.ts.
const SCRIPT = [
  'O professor escolhe o conteúdo, a dificuldade e as estruturas: if obrigatório, for proibido.',
  'O Milani gera o enunciado, a solução em C e os casos de teste, e mostra o andamento.',
  'Na revisão, o professor lê o enunciado e a solução, que já foi compilada.',
  'Os casos de teste rodam de novo: a saída esperada vem da execução, nunca de um modelo.',
  'O professor aprova, e a questão vai para a biblioteca.',
  'Na biblioteca, ele seleciona a questão e baixa o XML para importar no Moodle.',
  'A mesma questão pode ir para uma turma, organizada em semanas, listas e alunos.',
]

export function DemoVideo() {
  return (
    <section className={styles.section} aria-labelledby="video-titulo">
      <SectionHeader
        id="video-titulo"
        eyebrow="Vídeo"
        title="Do pedido ao XML do Moodle em um minuto."
        lead="Gravado na própria aplicação, com dados de demonstração."
      />
      {/* No autoplay and no download before a click: the page stays light. The
          file has no audio track, so there is no speech to caption: `muted` says
          so, and the script below is the text alternative for what is shown. */}
      <video
        className={styles.video}
        controls
        muted
        preload="none"
        poster={POSTER}
        width={1280}
        height={720}
      >
        <source src={VIDEO} type="video/webm" />
      </video>
      <Disclosure summary="Roteiro do vídeo">
        <ol className={styles.script}>
          {SCRIPT.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </Disclosure>
    </section>
  )
}
