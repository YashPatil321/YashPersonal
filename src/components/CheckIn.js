import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from 'react';
import { Check, RefreshCw, Search } from 'lucide-react';
import { ENTRY_FEE, feePayers, playerPayments } from '../lib/payments';
import { slotTime } from '../lib/plan';
import { remote } from '../lib/sync';
import { useStore } from '../state/store';
/**
 * Check-in desk: every team, who has arrived, and who still owes money. Saved online,
 * so every organizer device sees the same list within seconds.
 */
export function CheckInTab() {
    const { t, sync, update } = useStore();
    const [rows, setRows] = useState(null);
    const [feeNames, setFeeNames] = useState(new Set());
    const [loadError, setLoadError] = useState(null);
    const [q, setQ] = useState('');
    const [filter, setFilter] = useState('all');
    const load = () => {
        if (!sync?.passcode)
            return;
        setLoadError(null);
        remote
            .registrations(sync.url, sync.passcode)
            .then(setRows)
            .catch((e) => setLoadError(e.message || 'Could not load sign-ups'));
        remote
            .donations(sync.url, sync.passcode)
            .then((d) => setFeeNames(feePayers(d.map((x) => x.name))))
            .catch(() => undefined);
    };
    useEffect(load, [sync?.url, sync?.passcode]); // eslint-disable-line react-hooks/exhaustive-deps
    const pay = useMemo(() => (t ? playerPayments(t, rows, feeNames) : new Map()), [t, rows, feeNames]);
    if (!t)
        return _jsx("div", { className: "card empty", children: "Create the draw first." });
    const teamsIn = t.divisions.flatMap((d) => d.teamIds.map((id) => ({ id, d })));
    const owes = (teamId) => (t.teams[teamId]?.playerIds ?? []).some((p) => pay.get(p)?.status === 'due');
    const checked = teamsIn.filter((x) => t.teams[x.id]?.checkedIn).length;
    const all = [...pay.values()];
    const paid = all.filter((p) => p.status !== 'due').length;
    const collected = all.filter((p) => p.status === 'collected').reduce((n, p) => n + ENTRY_FEE + (p.donation ?? 0), 0);
    const stillDue = all.filter((p) => p.status === 'due').reduce((n, p) => n + p.due, 0);
    const setTeam = (teamId, checkedIn) => update((tt) => ({ ...tt, teams: { ...tt.teams, [teamId]: { ...tt.teams[teamId], checkedIn } }, updatedAt: Date.now() }));
    const setPaid = (playerId, on) => update((tt) => ({ ...tt, players: { ...tt.players, [playerId]: { ...tt.players[playerId], paidAt: on ? Date.now() : undefined } }, updatedAt: Date.now() }));
    const needle = q.trim().toLowerCase();
    const shown = (teamId) => {
        const team = t.teams[teamId];
        if (!team)
            return false;
        if (filter === 'waiting' && team.checkedIn)
            return false;
        if (filter === 'owes' && !owes(teamId))
            return false;
        if (!needle)
            return true;
        return [team.name, ...team.playerIds.map((p) => t.players[p]?.name ?? '')].some((n) => n.toLowerCase().includes(needle));
    };
    return (_jsxs("div", { className: "stack", style: { gap: 14 }, children: [_jsxs("div", { className: "checkin-stats", children: [_jsxs("div", { children: [_jsxs("b", { children: [checked, "/", teamsIn.length] }), _jsx("span", { children: "teams checked in" })] }), _jsxs("div", { children: [_jsxs("b", { children: [paid, "/", all.length] }), _jsx("span", { children: "players paid" })] }), _jsxs("div", { children: [_jsxs("b", { children: ["$", collected] }), _jsx("span", { children: "collected today" })] }), _jsxs("div", { children: [_jsxs("b", { children: ["$", stillDue] }), _jsx("span", { children: "still to collect" })] })] }), loadError && (_jsxs("div", { className: "alert alert-error small", children: ["Couldn\u2019t load sign-ups to check payments (", loadError, ").", ' ', _jsx("button", { className: "btn btn-sm", onClick: load, children: "Try again" })] })), _jsxs("div", { className: "checkin-tools", children: [_jsxs("label", { className: "checkin-search", children: [_jsx(Search, { size: 16 }), _jsx("input", { className: "input", placeholder: "Search a name", value: q, onChange: (e) => setQ(e.target.value) })] }), _jsx("div", { className: "segmented", role: "tablist", children: [
                            ['all', 'Everyone'],
                            ['waiting', 'Not here yet'],
                            ['owes', 'Owes money'],
                        ].map(([id, label]) => (_jsx("button", { role: "tab", "aria-selected": filter === id, className: filter === id ? 'on' : '', onClick: () => setFilter(id), children: label }, id))) }), _jsxs("button", { className: "btn btn-sm btn-ghost", onClick: load, title: "Reload payments from the sign-ups", children: [_jsx(RefreshCw, { size: 14 }), " Payments"] })] }), t.divisions.map((d) => {
                const ids = d.teamIds.filter(shown).sort((a, b) => t.teams[a].name.localeCompare(t.teams[b].name));
                if (!ids.length)
                    return null;
                return (_jsxs("div", { className: "card list-card", children: [_jsxs("div", { className: "checkin-div", children: [d.name, " ", _jsxs("span", { className: "muted small", children: [ids.length, " teams"] })] }), ids.map((id) => (_jsx(TeamRow, { t: t, teamId: id, pay: pay, onCheck: (on) => setTeam(id, on), onPaid: setPaid }, id)))] }, d.id));
            }), _jsx("div", { className: "small muted", children: "Check-ins and cash payments save online straight away, so every organizer phone sees the same list. Online payments come from the sign-ups (Venmo or Zelle marked as sent)." })] }));
}
function firstGame(t, teamId) {
    const mine = Object.values(t.matches)
        .filter((m) => m.plan && m.status === 'pending' && [m.a, m.b].some((s) => s.kind === 'team' && s.teamId === teamId))
        .sort((a, b) => a.plan.slot - b.plan.slot)[0];
    return mine ? `${slotTime(t, mine.plan.slot)} on ${mine.plan.court}` : null;
}
function TeamRow({ t, teamId, pay, onCheck, onPaid, }) {
    const team = t.teams[teamId];
    const division = t.divisions.find((d) => d.teamIds.includes(teamId));
    const group = division?.pools.findIndex((p) => p.teamIds.includes(teamId)) ?? -1;
    const first = firstGame(t, teamId);
    return (_jsxs("div", { className: `checkin-row ${team.checkedIn ? 'in' : ''}`, children: [_jsxs("div", { className: "checkin-team", children: [_jsx("div", { className: "bold", children: team.name }), _jsxs("div", { className: "tiny muted", children: [group >= 0 ? `Group ${String.fromCharCode(65 + group)}` : '', first ? ` · First game ${first}` : ''] }), _jsx("div", { className: "checkin-players", children: team.playerIds.map((pid) => {
                            const p = pay.get(pid);
                            const name = t.players[pid]?.name ?? '—';
                            if (!p)
                                return _jsx("span", { className: "pay-chip", children: name }, pid);
                            if (p.status === 'online')
                                return (_jsxs("span", { className: "pay-chip ok", children: [name, " \u00B7 paid (", p.method === 'website' ? 'on website' : p.method, ")"] }, pid));
                            if (p.status === 'collected')
                                return (_jsxs("button", { className: "pay-chip ok", title: "Tap to undo", onClick: () => onPaid(pid, false), children: [_jsx(Check, { size: 12 }), " ", name, " \u00B7 paid at desk"] }, pid));
                            return (_jsxs("button", { className: "pay-chip due", title: p.note, onClick: () => onPaid(pid, true), children: [name, " \u00B7 owes $", p.due, p.donation ? ` (incl. $${p.donation} donation)` : '', " \u00B7 tap when paid"] }, pid));
                        }) })] }), _jsx("button", { className: `btn ${team.checkedIn ? 'btn-checked' : 'btn-primary'}`, onClick: () => onCheck(!team.checkedIn), children: team.checkedIn ? (_jsxs(_Fragment, { children: [_jsx(Check, { size: 16 }), " Checked in"] })) : ('Check in') })] }));
}
