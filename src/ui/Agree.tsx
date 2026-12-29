/** Sign-Speak asks every person whose signing is read to accept its terms. */
export function Agree({ agreed, onChange }: { agreed: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="agree">
      <input type="checkbox" checked={agreed} onChange={(e) => onChange(e.target.checked)} />
      <span>
        I agree to Sign-Speak’s{' '}
        <a href="https://www.sign-speak.com/legal/customer" target="_blank" rel="noreferrer">
          user agreement
        </a>{' '}
        and{' '}
        <a href="https://www.sign-speak.com/legal/privacy" target="_blank" rel="noreferrer">
          privacy policy
        </a>
        , which cover reading my signing.
      </span>
    </label>
  )
}
