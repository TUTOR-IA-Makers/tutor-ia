import {
  ExternalLink,
  FileCode2,
  FileImage,
  FileText,
  Link2,
  NotebookText,
  Presentation,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { Icon } from '@/components/ui'
import { formatBytes, type Material } from '@/domain'
import { cx } from '@/lib/cx'
import { useServices } from '@/services'
import styles from './Classroom.module.css'
import { useDeleteMaterial } from './mutations'

function iconFor(material: Material): LucideIcon {
  if (material.kind === 'link') return Link2
  if (material.kind === 'texto') return NotebookText
  const type = material.contentType ?? ''
  if (type.startsWith('image/')) return FileImage
  if (type.includes('presentation') || type.includes('powerpoint')) return Presentation
  if (type.startsWith('text/')) return FileCode2
  return FileText
}

function describe(material: Material): string {
  if (material.kind === 'link') {
    try {
      return new URL(material.url ?? '').hostname
    } catch {
      return 'Link'
    }
  }
  if (material.kind === 'texto') return 'Texto'
  const extension = material.fileName?.split('.').pop()?.toUpperCase() ?? 'Arquivo'
  return material.size === null ? extension : `${extension} · ${formatBytes(material.size)}`
}

function RemoveButton({ material }: { material: Material }) {
  const [armed, setArmed] = useState(false)
  const remove = useDeleteMaterial()
  return (
    <button
      type="button"
      className={cx(styles.iconButton, armed && styles.iconButtonDanger)}
      disabled={remove.isPending}
      aria-label={armed ? `Confirmar remoção de ${material.title}` : `Remover ${material.title}`}
      onBlur={() => {
        setArmed(false)
      }}
      onClick={() => {
        if (armed) remove.mutate(material.id)
        else setArmed(true)
      }}
    >
      <Icon icon={Trash2} />
      {armed && <span>Remover?</span>}
    </button>
  )
}

export function MaterialRow({ material, editable }: { material: Material; editable: boolean }) {
  const { classroom } = useServices()
  const icon = <Icon icon={iconFor(material)} size="md" />
  const meta = <span className={styles.muted}>{describe(material)}</span>

  if (material.kind === 'texto') {
    return (
      <li className={styles.materialRow}>
        <details className={styles.materialText}>
          <summary className={styles.material}>
            <span className={styles.materialIcon} aria-hidden="true">
              {icon}
            </span>
            <span className={styles.materialBody}>
              <span className={styles.materialTitle}>{material.title}</span>
              {meta}
            </span>
          </summary>
          <p className={styles.prose}>{material.body}</p>
        </details>
        {editable && <RemoveButton material={material} />}
      </li>
    )
  }

  const href =
    material.kind === 'link' ? (material.url ?? '#') : classroom.materialFileUrl(material.id)
  return (
    <li className={styles.materialRow}>
      <a href={href} target="_blank" rel="noopener noreferrer" className={styles.material}>
        <span className={styles.materialIcon} aria-hidden="true">
          {icon}
        </span>
        <span className={styles.materialBody}>
          <span className={styles.materialTitle}>
            {material.title}
            <span className="visually-hidden"> (abre em nova aba)</span>
          </span>
          {meta}
          {material.kind === 'link' && material.body && (
            <span className={styles.muted}>{material.body}</span>
          )}
        </span>
        <Icon icon={ExternalLink} className={styles.materialOpen} />
      </a>
      {editable && <RemoveButton material={material} />}
    </li>
  )
}

export function MaterialList({
  materials,
  editable = false,
}: {
  materials: readonly Material[]
  editable?: boolean
}) {
  return (
    <ul className={styles.materials}>
      {materials.map((material) => (
        <MaterialRow key={material.id} material={material} editable={editable} />
      ))}
    </ul>
  )
}
