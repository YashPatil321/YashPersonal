import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { BRAND } from '../brand';
import { ENTRY_FEE, FEE_TAG } from '../lib/payments';
import { remote } from '../lib/sync';
import { useStore } from '../state/store';
const METHODS = [
    { value: 'Venmo', hint: BRAND.payment.venmo },
    { value: 'Zelle', hint: BRAND.payment.zelle },
];
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
/**
 * For players who still owe their entry fee after the event. Recorded with the
 * donations (named "… (entry fee)") so it counts toward the total, and the
 * organizer's check-in list marks those players as paid.
 */
export function PayFeeForm({ onDone }) {
    const { sync } = useStore();
    const [name, setName] = useState('');
    const [partner, setPartner] = useState('');
    const [both, setBoth] = useState(false);
    const [email, setEmail] = useState('');
    const [payment, setPayment] = useState('');
    const [paid, setPaid] = useState(false);
    const [honeypot, setHoneypot] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [done, setDone] = useState(null);
    const amount = ENTRY_FEE * (both ? 2 : 1);
    const submit = async () => {
        setError(null);
        if (!name.trim())
            return setError('Please enter your full name.');
        if (both && !partner.trim())
            return setError('Please enter your partner’s full name.');
        if (email.trim() && !emailOk(email))
            return setError('Please check your email.');
        if (!payment)
            return setError('Please choose Venmo or Zelle.');
        if (!paid)
            return setError('Please confirm you’ve sent the payment.');
        if (!sync)
            return;
        setBusy(true);
        try {
            const who = both ? `${name.trim()} + ${partner.trim()}` : name.trim();
            await remote.donate(sync.url, { name: `${who} ${FEE_TAG}`, email, amount, payment, paid, anonymous: false }, honeypot);
            setDone(amount);
            onDone?.();
            window.scrollTo({ top: 0 });
        }
        catch (e) {
            setError(e.message || 'Something went wrong. Please try again.');
        }
        finally {
            setBusy(false);
        }
    };
    if (done !== null) {
        return (_jsxs("div", { className: "card register-done", children: [_jsx(CheckCircle2, { size: 44, color: "var(--win)" }), _jsxs("h2", { children: ["Thank you, ", name.trim().split(' ')[0]] }), _jsxs("p", { className: "muted", children: ["Your $", done, " entry fee is recorded. It supports SACS and the ", BRAND.charity.name, "."] }), _jsx("div", { className: "row", style: { justifyContent: 'center' }, children: _jsx("a", { className: "btn btn-primary", href: "#/", children: "Back to home" }) })] }));
    }
    return (_jsxs("form", { className: "stack register-form", style: { gap: 14 }, noValidate: true, onSubmit: (e) => {
            e.preventDefault();
            void submit();
        }, children: [_jsxs("div", { className: "card", children: [_jsx("h2", { children: "Pay your entry fee" }), _jsxs("p", { className: "small muted", style: { marginTop: -4 }, children: ["For players who still owe the $", ENTRY_FEE, " per player entry fee."] }), _jsxs("div", { className: "form-grid", children: [_jsxs("label", { className: "field", children: ["Your full name *", _jsx("input", { className: "input", autoComplete: "name", value: name, onChange: (e) => setName(e.target.value) })] }), _jsxs("label", { className: "field", children: ["Email (optional)", _jsx("input", { className: "input", type: "email", autoComplete: "email", value: email, onChange: (e) => setEmail(e.target.value) })] })] }), _jsxs("div", { className: "field", style: { marginTop: 12 }, children: ["Paying for *", _jsxs("div", { className: "choice-grid compact", role: "radiogroup", "aria-label": "Paying for", children: [_jsxs("label", { className: `choice ${!both ? 'on' : ''}`, children: [_jsx("input", { type: "radio", name: "fee-for", checked: !both, onChange: () => { setBoth(false); setPaid(false); } }), _jsxs("span", { className: "choice-title", children: ["Just me \u00B7 $", ENTRY_FEE] })] }), _jsxs("label", { className: `choice ${both ? 'on' : ''}`, children: [_jsx("input", { type: "radio", name: "fee-for", checked: both, onChange: () => { setBoth(true); setPaid(false); } }), _jsxs("span", { className: "choice-title", children: ["Me and my partner \u00B7 $", ENTRY_FEE * 2] })] })] })] }), both && (_jsxs("label", { className: "field", style: { marginTop: 12 }, children: ["Partner\u2019s full name *", _jsx("input", { className: "input", value: partner, onChange: (e) => setPartner(e.target.value) })] })), _jsxs("div", { className: "field", style: { marginTop: 14 }, children: ["Payment method *", _jsx("div", { className: "choice-grid", role: "radiogroup", "aria-label": "Payment method", children: METHODS.map((m) => (_jsxs("label", { className: `choice ${payment === m.value ? 'on' : ''}`, children: [_jsx("input", { type: "radio", name: "fee-payment", checked: payment === m.value, onChange: () => { setPayment(m.value); setPaid(false); } }), _jsx("span", { className: "choice-title", children: m.value }), _jsx("span", { className: "choice-hint", children: m.hint })] }, m.value))) })] }), _jsxs("div", { className: "total-box", style: { marginTop: 14 }, children: [_jsxs("div", { className: "total-line total-sum", children: [_jsx("span", { children: "Total" }), _jsxs("b", { children: ["$", amount] })] }), _jsxs("div", { className: "total-note", children: ["Please include ", _jsxs("b", { children: [name.trim() || 'your name', " \u2013 SACS entry fee"] }), " in the payment note."] })] }), _jsxs("label", { className: "check", style: { marginTop: 12, fontWeight: 600 }, children: [_jsx("input", { type: "checkbox", checked: paid, onChange: (e) => setPaid(e.target.checked) }), "I\u2019ve sent $", amount, payment ? ` via ${payment}` : '', ". *"] })] }), _jsx("div", { className: "hp", "aria-hidden": "true", children: _jsxs("label", { children: ["Website", _jsx("input", { tabIndex: -1, autoComplete: "off", value: honeypot, onChange: (e) => setHoneypot(e.target.value) })] }) }), error && _jsx("div", { className: "alert alert-error", children: error }), _jsx("div", { className: "row", children: _jsx("button", { className: "btn btn-primary btn-lg", type: "submit", disabled: busy, children: busy ? 'Submitting…' : `Pay $${amount} entry fee` }) })] }));
}
