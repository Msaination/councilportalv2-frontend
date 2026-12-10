'use client'

import { useId, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export type PasswordInputProps = {
  value: string
  onChange: (value: string) => void
  label: string
  required?: boolean
  disabled?: boolean
  autoComplete?: string
  minLength?: number
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>

/** Password field with a high-contrast reveal toggle and a strongly outlined
 *  box, so it stays legible on the pale portal background. */
export function PasswordInput({
  value, onChange, label, required, disabled, autoComplete, minLength, className, ...rest
}: PasswordInputProps) {
  const id = useId()
  const [visible, setVisible] = useState(false)

  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium block mb-1">
        {label}
        {required && (
          <span className="text-destructive" aria-hidden="true"> *</span>
        )}
      </label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          disabled={disabled}
          minLength={minLength}
          autoComplete={autoComplete}
          className={cn('pr-10 border-foreground/40', className)}
          {...rest}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          disabled={disabled}
          className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-1 text-foreground hover:bg-secondary disabled:opacity-50"
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  )
}

const STRENGTH_LABELS = ['Very weak', 'Weak', 'Fair', 'Good', 'Strong'] as const
const STRENGTH_STYLES = [
  'bg-destructive',
  'bg-orange-500',
  'bg-amber-500',
  'bg-lime-600',
  'bg-brand',
] as const

export const PASSWORD_REQUIREMENTS = [
  { key: 'length', label: 'At least 8 characters', test: (v: string) => v.length >= 8 },
  { key: 'letter', label: 'Contains a letter', test: (v: string) => /[A-Za-z]/.test(v) },
  { key: 'number', label: 'Contains a number', test: (v: string) => /\d/.test(v) },
  { key: 'symbol', label: 'Contains a symbol', test: (v: string) => /[^A-Za-z0-9]/.test(v) },
  { key: 'mixed', label: 'Upper and lower case', test: (v: string) => /[a-z]/.test(v) && /[A-Z]/.test(v) },
] as const

function scorePassword(value: string): number {
  if (!value) return 0
  return PASSWORD_REQUIREMENTS.filter((req) => req.test(value)).length
}

/** Live strength meter + requirement checklist. Shown while the user types. */
export function PasswordStrength({ value, minLength = 8 }: { value: string; minLength?: number }) {
  const score = scorePassword(value)
  const label = STRENGTH_LABELS[Math.min(score, STRENGTH_LABELS.length - 1)]
  const canSubmit = value.length >= minLength

  return (
    <div className="space-y-2" aria-live="polite">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1">
          {STRENGTH_LABELS.map((_, index) => (
            <span
              key={index}
              className={cn(
                'h-1.5 flex-1 rounded-full',
                index < score ? STRENGTH_STYLES[Math.min(score - 1, STRENGTH_STYLES.length - 1)] : 'bg-secondary',
              )}
            />
          ))}
        </div>
        <span className="text-xs font-medium w-20 text-right">
          {value ? label : ''}
        </span>
      </div>
      <ul className="grid gap-1 text-xs sm:grid-cols-2">
        {PASSWORD_REQUIREMENTS.map((req) => {
          const met = req.test(value)
          return (
            <li
              key={req.key}
              className={cn(
                'flex items-center gap-1.5',
                met ? 'text-brand' : 'text-muted-foreground',
              )}
            >
              <span aria-hidden="true">{met ? '✓' : '○'}</span>
              {req.label}
            </li>
          )
        })}
      </ul>
      {!canSubmit && value && (
        <p className="text-xs text-destructive">
          Password must be at least {minLength} characters.
        </p>
      )}
    </div>
  )
}
