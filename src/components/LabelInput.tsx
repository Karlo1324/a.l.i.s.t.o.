import { useId, useState, type ComponentPropsWithoutRef, type CSSProperties } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import './LabelInput.css'

type LabelInputProps = Omit<ComponentPropsWithoutRef<'input'>, 'placeholder' | 'type'> & {
  label: string
  type: 'email' | 'tel' | 'password'
}

export function LabelInput({ label, type, id, ...props }: LabelInputProps) {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const [show, setShow] = useState(false)
  const secret = type === 'password'

  return (
    <div className="label-input" data-secret={secret}>
      <input {...props} id={fieldId} className="label-input-field" type={secret && show ? 'text' : type} placeholder=" " />
      <label className="label-input-label" htmlFor={fieldId}>
        <span className="sr-only">{label}</span>
        <span aria-hidden="true" className="label-input-letters">{Array.from(label, (letter, i) => (
          <span key={i} style={{ '--letter': i } as CSSProperties}>{letter}</span>
        ))}</span>
      </label>
      {secret && (
        <button type="button" className="label-input-eye" aria-label={show ? 'Hide password' : 'Show password'}
          onPointerDown={event => { if (document.activeElement?.id === fieldId) event.preventDefault() }}
          onClick={() => setShow(value => !value)}>
          {show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </button>
      )}
    </div>
  )
}
