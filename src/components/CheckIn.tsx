import { useEffect, useMemo, useState } from 'react';
import { Check, RefreshCw, Search } from 'lucide-react';
import { ENTRY_FEE, feePayers, playerPayments } from '../lib/payments';
import type { PlayerPayment } from '../lib/payments';
import { slotTime } from '../lib/plan';
import { remote } from '../lib/sync';
import type { Tournament } from '../lib/types';
import { useStore } from '../state/store';

type Filter = 'all' | 'waiting' | 'owes';

/**
 * Check-in desk: every team, who has arrived, and who still owes money. Saved online,
 * so every organizer device sees the same list within seconds.
 */
export function CheckInTab() {
  const { t, sync, update } = useStore();
  const [rows, setRows] = useState<string[][] | null>(null);
  const [feeNames, setFeeNames] = useState<Set<string>>(new Set());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const load = () => {
    if (!sync?.passcode) return;
    setLoadError(null);
    remote
      .registrations(sync.url, sync.passcode)
      .then(setRows)
      .catch((e: Error) => setLoadError(e.message || 'Could not load sign-ups'));
    remote
      .donations(sync.url, sync.passcode)
      .then((d) => setFeeNames(feePayers(d.map((x) => x.name))))
      .catch(() => undefined);
  };
  useEffect(load, [sync?.url, sync?.passcode]); // eslint-disable-line react-hooks/exhaustive-deps

  const pay = useMemo(() => (t ? playerPayments(t, rows, feeNames) : new Map<string, PlayerPayment>()), [t, rows, feeNames]);
  if (!t) return <div className="card empty">Create the draw first.</div>;

  const teamsIn = t.divisions.flatMap((d) => d.teamIds.map((id) => ({ id, d })));
  const owes = (teamId: string) => (t.teams[teamId]?.playerIds ?? []).some((p) => pay.get(p)?.status === 'due');
  const checked = teamsIn.filter((x) => t.teams[x.id]?.checkedIn).length;
  const all = [...pay.values()];
  const paid = all.filter((p) => p.status !== 'due').length;
  const collected = all.filter((p) => p.status === 'collected').reduce((n, p) => n + ENTRY_FEE + (p.donation ?? 0), 0);
  const stillDue = all.filter((p) => p.status === 'due').reduce((n, p) => n + p.due, 0);

  const setTeam = (teamId: string, checkedIn: boolean) =>
    update((tt) => ({ ...tt, teams: { ...tt.teams, [teamId]: { ...tt.teams[teamId], checkedIn } }, updatedAt: Date.now() }));
  const setPaid = (playerId: string, on: boolean) =>
    update((tt) => ({ ...tt, players: { ...tt.players, [playerId]: { ...tt.players[playerId], paidAt: on ? Date.now() : undefined } }, updatedAt: Date.now() }));

  const needle = q.trim().toLowerCase();
  const shown = (teamId: string) => {
    const team = t.teams[teamId];
    if (!team) return false;
    if (filter === 'waiting' && team.checkedIn) return false;
    if (filter === 'owes' && !owes(teamId)) return false;
    if (!needle) return true;
    return [team.name, ...team.playerIds.map((p) => t.players[p]?.name ?? '')].some((n) => n.toLowerCase().includes(needle));
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="checkin-stats">
        <div>
          <b>
            {checked}/{teamsIn.length}
          </b>
          <span>teams checked in</span>
        </div>
        <div>
          <b>
            {paid}/{all.length}
          </b>
          <span>players paid</span>
        </div>
        <div>
          <b>${collected}</b>
          <span>collected today</span>
        </div>
        <div>
          <b>${stillDue}</b>
          <span>still to collect</span>
        </div>
      </div>

      {loadError && (
        <div className="alert alert-error small">
          Couldn’t load sign-ups to check payments ({loadError}).{' '}
          <button className="btn btn-sm" onClick={load}>
            Try again
          </button>
        </div>
      )}

      <div className="checkin-tools">
        <label className="checkin-search">
          <Search size={16} />
          <input className="input" placeholder="Search a name" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="segmented" role="tablist">
          {(
            [
              ['all', 'Everyone'],
              ['waiting', 'Not here yet'],
              ['owes', 'Owes money'],
            ] as Array<[Filter, string]>
          ).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={filter === id} className={filter === id ? 'on' : ''} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
        <button className="btn btn-sm btn-ghost" onClick={load} title="Reload payments from the sign-ups">
          <RefreshCw size={14} /> Payments
        </button>
      </div>

      {t.divisions.map((d) => {
        const ids = d.teamIds.filter(shown).sort((a, b) => t.teams[a].name.localeCompare(t.teams[b].name));
        if (!ids.length) return null;
        return (
          <div key={d.id} className="card list-card">
            <div className="checkin-div">
              {d.name} <span className="muted small">{ids.length} teams</span>
            </div>
            {ids.map((id) => (
              <TeamRow key={id} t={t} teamId={id} pay={pay} onCheck={(on) => setTeam(id, on)} onPaid={setPaid} />
            ))}
          </div>
        );
      })}
      <div className="small muted">
        Check-ins and cash payments save online straight away, so every organizer phone sees the same list. Online payments come from
        the sign-ups (Venmo or Zelle marked as sent).
      </div>
    </div>
  );
}

function firstGame(t: Tournament, teamId: string): string | null {
  const mine = Object.values(t.matches)
    .filter((m) => m.plan && m.status === 'pending' && [m.a, m.b].some((s) => s.kind === 'team' && s.teamId === teamId))
    .sort((a, b) => a.plan!.slot - b.plan!.slot)[0];
  return mine ? `${slotTime(t, mine.plan!.slot)} on ${mine.plan!.court}` : null;
}

function TeamRow({
  t,
  teamId,
  pay,
  onCheck,
  onPaid,
}: {
  t: Tournament;
  teamId: string;
  pay: Map<string, PlayerPayment>;
  onCheck: (on: boolean) => void;
  onPaid: (playerId: string, on: boolean) => void;
}) {
  const team = t.teams[teamId];
  const division = t.divisions.find((d) => d.teamIds.includes(teamId));
  const group = division?.pools.findIndex((p) => p.teamIds.includes(teamId)) ?? -1;
  const first = firstGame(t, teamId);
  return (
    <div className={`checkin-row ${team.checkedIn ? 'in' : ''}`}>
      <div className="checkin-team">
        <div className="bold">{team.name}</div>
        <div className="tiny muted">
          {group >= 0 ? `Group ${String.fromCharCode(65 + group)}` : ''}
          {first ? ` · First game ${first}` : ''}
        </div>
        <div className="checkin-players">
          {team.playerIds.map((pid) => {
            const p = pay.get(pid);
            const name = t.players[pid]?.name ?? '—';
            if (!p) return <span key={pid} className="pay-chip">{name}</span>;
            if (p.status === 'online')
              return (
                <span key={pid} className="pay-chip ok">
                  {name} · paid ({p.method === 'website' ? 'on website' : p.method})
                </span>
              );
            if (p.status === 'collected')
              return (
                <button key={pid} className="pay-chip ok" title="Tap to undo" onClick={() => onPaid(pid, false)}>
                  <Check size={12} /> {name} · paid at desk
                </button>
              );
            return (
              <button key={pid} className="pay-chip due" title={p.note} onClick={() => onPaid(pid, true)}>
                {name} · owes ${p.due}
                {p.donation ? ` (incl. $${p.donation} donation)` : ''} · tap when paid
              </button>
            );
          })}
        </div>
      </div>
      <button className={`btn ${team.checkedIn ? 'btn-checked' : 'btn-primary'}`} onClick={() => onCheck(!team.checkedIn)}>
        {team.checkedIn ? (
          <>
            <Check size={16} /> Checked in
          </>
        ) : (
          'Check in'
        )}
      </button>
    </div>
  );
}
