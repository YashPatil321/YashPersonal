import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { BRAND } from '../brand';
import { ENTRY_FEE, FEE_TAG } from '../lib/payments';
import { remote } from '../lib/sync';
import type { DonationEntry } from '../lib/sync';
import { useStore } from '../state/store';

const METHODS: Array<{ value: DonationEntry['payment']; hint: string }> = [
  { value: 'Venmo', hint: BRAND.payment.venmo },
  { value: 'Zelle', hint: BRAND.payment.zelle },
];
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/**
 * For players who still owe their entry fee after the event. Recorded with the
 * donations (named "… (entry fee)") so it counts toward the total, and the
 * organizer's check-in list marks those players as paid.
 */
export function PayFeeForm({ onDone }: { onDone?: () => void }) {
  const { sync } = useStore();
  const [name, setName] = useState('');
  const [partner, setPartner] = useState('');
  const [both, setBoth] = useState(false);
  const [email, setEmail] = useState('');
  const [payment, setPayment] = useState<DonationEntry['payment']>('');
  const [paid, setPaid] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  const amount = ENTRY_FEE * (both ? 2 : 1);

  const submit = async () => {
    setError(null);
    if (!name.trim()) return setError('Please enter your full name.');
    if (both && !partner.trim()) return setError('Please enter your partner’s full name.');
    if (email.trim() && !emailOk(email)) return setError('Please check your email.');
    if (!payment) return setError('Please choose Venmo or Zelle.');
    if (!paid) return setError('Please confirm you’ve sent the payment.');
    if (!sync) return;
    setBusy(true);
    try {
      const who = both ? `${name.trim()} + ${partner.trim()}` : name.trim();
      await remote.donate(sync.url, { name: `${who} ${FEE_TAG}`, email, amount, payment, paid, anonymous: false }, honeypot);
      setDone(amount);
      onDone?.();
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError((e as Error).message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (done !== null) {
    return (
      <div className="card register-done">
        <CheckCircle2 size={44} color="var(--win)" />
        <h2>Thank you, {name.trim().split(' ')[0]}</h2>
        <p className="muted">
          Your ${done} entry fee is recorded. It supports SACS and the {BRAND.charity.name}.
        </p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <a className="btn btn-primary" href="#/">
            Back to home
          </a>
        </div>
      </div>
    );
  }

  return (
    <form
      className="stack register-form"
      style={{ gap: 14 }}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="card">
        <h2>Pay your entry fee</h2>
        <p className="small muted" style={{ marginTop: -4 }}>
          For players who still owe the ${ENTRY_FEE} per player entry fee.
        </p>
        <div className="form-grid">
          <label className="field">
            Your full name *
            <input className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            Email (optional)
            <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        </div>
        <div className="field" style={{ marginTop: 12 }}>
          Paying for *
          <div className="choice-grid compact" role="radiogroup" aria-label="Paying for">
            <label className={`choice ${!both ? 'on' : ''}`}>
              <input type="radio" name="fee-for" checked={!both} onChange={() => { setBoth(false); setPaid(false); }} />
              <span className="choice-title">Just me · ${ENTRY_FEE}</span>
            </label>
            <label className={`choice ${both ? 'on' : ''}`}>
              <input type="radio" name="fee-for" checked={both} onChange={() => { setBoth(true); setPaid(false); }} />
              <span className="choice-title">Me and my partner · ${ENTRY_FEE * 2}</span>
            </label>
          </div>
        </div>
        {both && (
          <label className="field" style={{ marginTop: 12 }}>
            Partner’s full name *
            <input className="input" value={partner} onChange={(e) => setPartner(e.target.value)} />
          </label>
        )}
        <div className="field" style={{ marginTop: 14 }}>
          Payment method *
          <div className="choice-grid" role="radiogroup" aria-label="Payment method">
            {METHODS.map((m) => (
              <label key={m.value} className={`choice ${payment === m.value ? 'on' : ''}`}>
                <input type="radio" name="fee-payment" checked={payment === m.value} onChange={() => { setPayment(m.value); setPaid(false); }} />
                <span className="choice-title">{m.value}</span>
                <span className="choice-hint">{m.hint}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="total-box" style={{ marginTop: 14 }}>
          <div className="total-line total-sum">
            <span>Total</span>
            <b>${amount}</b>
          </div>
          <div className="total-note">
            Please include <b>{name.trim() || 'your name'} – SACS entry fee</b> in the payment note.
          </div>
        </div>
        <label className="check" style={{ marginTop: 12, fontWeight: 600 }}>
          <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
          I’ve sent ${amount}{payment ? ` via ${payment}` : ''}. *
        </label>
      </div>

      <div className="hp" aria-hidden="true">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
        </label>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="row">
        <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>
          {busy ? 'Submitting…' : `Pay $${amount} entry fee`}
        </button>
      </div>
    </form>
  );
}
