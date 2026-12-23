import { zodResolver } from '@hookform/resolvers/zod'
import { Check, Circle } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { Button, Field, Icon, TextInput } from '@/components/ui'
import { ACCESS_URL } from '@/features/landing'
import { cx } from '@/lib/cx'
import { AuthFeedback } from './AuthFeedback'
import styles from './AuthForm.module.css'
import { PasswordInput } from './PasswordInput'
import { passwordRequirements, SIGNUP_DEFAULTS, signupSchema, type SignupValues } from './schema'
import { useSignup } from './useAuthSubmit'

export function SignupForm() {
  const { submit, isPending, error, lockSeconds } = useSignup()
  const {
    control,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: SIGNUP_DEFAULTS,
    mode: 'onTouched',
  })
  const [password, role] = useWatch({ control, name: ['password', 'role'] })
  const student = role === 'aluno'
  const requirements = passwordRequirements(password)
  const onSubmit = handleSubmit(submit)
  const locked = lockSeconds > 0

  return (
    <form className={styles.form} noValidate onSubmit={(event) => void onSubmit(event)}>
      <AuthFeedback error={error} locked={locked} />

      <fieldset className={styles.roles}>
        <legend className={styles.rolesLegend}>Você é</legend>
        <label className={styles.role}>
          <input type="radio" value="professor" {...register('role')} />
          <span>Professor(a)</span>
        </label>
        <label className={styles.role}>
          <input type="radio" value="aluno" {...register('role')} />
          <span>Aluno(a)</span>
        </label>
      </fieldset>

      <Field label="Nome completo" required error={errors.name?.message}>
        {(field) => <TextInput {...field} {...register('name')} autoComplete="name" />}
      </Field>

      <Field label="E-mail" required error={errors.email?.message}>
        {(field) => (
          <TextInput
            {...field}
            {...register('email')}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
          />
        )}
      </Field>

      <div className={styles.group}>
        <Field label="Senha" required error={errors.password?.message}>
          {(field) => (
            <PasswordInput {...field} {...register('password')} autoComplete="new-password" />
          )}
        </Field>
        <ul className={styles.requirements} aria-label="Requisitos da senha">
          {requirements.map(({ id, label, met }) => (
            <li key={id} className={cx(styles.requirement, met && styles.met)}>
              <Icon icon={met ? Check : Circle} />
              <span>{label}</span>
              <span className="visually-hidden">{met ? '(atendido)' : '(pendente)'}</span>
            </li>
          ))}
        </ul>
      </div>

      <Field label="Confirme a senha" required error={errors.confirmPassword?.message}>
        {(field) => (
          <PasswordInput {...field} {...register('confirmPassword')} autoComplete="new-password" />
        )}
      </Field>

      <Field
        label={student ? 'Código da turma' : 'Código de convite'}
        required
        hint={
          student ? (
            'O professor mostra o código da turma em sala. Você entra na turma ao criar a conta.'
          ) : (
            <>
              Quem libera o acesso envia o código. Não recebeu?{' '}
              <a href={ACCESS_URL}>Peça um convite</a>.
            </>
          )
        }
        error={errors.inviteCode?.message}
      >
        {(field) => (
          <TextInput
            {...field}
            {...register('inviteCode')}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className={styles.code}
          />
        )}
      </Field>

      <Button
        type="submit"
        variant="primary"
        size="lg"
        block
        isLoading={isPending}
        disabled={locked}
      >
        {locked ? `Aguarde ${String(lockSeconds)} s` : 'Criar conta'}
      </Button>
    </form>
  )
}
