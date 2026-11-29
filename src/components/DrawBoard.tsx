import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { addLateTeam, canAddLateTeam, setDivisionPools } from '../lib/generate';
import { uid } from '../lib/ids';
import { averageRating, distinctTeamNames, teamDisplayName } from '../lib/registrations';
import type { Division, Player, Team, Tournament } from '../lib/types';
import { useStore } from '../state/store';
import { Bracket } from './Bracket';

type Groups = Array<{ id: string; teamIds: string[] }>;

/** Groups as the board shows them: a round-robin division is one big group. */
function groupsOf(div: Division): Groups {
  if (div.settings.format === 'pools_playoff' && div.pools.length) return div.pools.map((p) => ({ id: p.id, teamIds: p.teamIds.slice() }));
  return [{ id: 'all', teamIds: div.teamIds.slice() }];
}

/**
 * The organizer's visual draw: every division's groups as columns of team cards,
 * with the bracket those groups feed right underneath. Tap a team, then tap a group
 * to move it (or drag on a computer); add teams, add groups, pick how many advance.
 */
export function DrawBoard() {
  const { t, resolved, update } = useStore();
  if (!t || !resolved) return null;
  return (
    <div className="stack" style={{ gap: 14 }}>
      {t.divisions.map((div) => (
        <DivisionBoard key={div.id} t={t} div={div} update={update} rd={resolved.divisions[div.id]} />
      ))}
    </div>
  );
}

function DivisionBoard({
  t,
  div,
  rd,
  update,
}: {
  t: Tournament;
  div: Division;
  rd: Parameters<typeof Bracket>[0]['rd'] | undefined;
  update: (fn: (t: Tournament) => Tournament) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState<Record<string, { p1: string; p2: string }>>({});
  const groups = groupsOf(div);
  const started = Object.values(t.matches).some((m) => m.divisionId === div.id && m.status !== 'pending');
  const advance = div.settings.advancePerPool || 2;
  const letter = (i: number) => String.fromCharCode(65 + i);

  /** Rebuild this division's groups and bracket (asks first if games have been played). */
  const rebuild = (next: Groups, adv = advance) => {
    if (started && !window.confirm(`Games have already been played in ${div.name}. Changing the groups clears its scores. Continue?`)) return;
    update((tt) => setDivisionPools(tt, div.id, next.map((g) => ({ id: g.id === 'all' ? undefined : g.id, teamIds: g.teamIds })), adv));
    setPicked(null);
  };

  const moveTo = (teamId: string, groupId: string) => {
    const from = groups.find((g) => g.teamIds.includes(teamId));
    if (!from || from.id === groupId) return setPicked(null);
    rebuild(groups.map((g) => ({ ...g, teamIds: g.id === groupId ? [...g.teamIds, teamId] : g.teamIds.filter((id) => id !== teamId) })));
  };

  const removeTeam = (teamId: string) => {
    if (!window.confirm(`Take ${t.teams[teamId]?.name} out of ${div.name}?`)) return;
    rebuild(groups.map((g) => ({ ...g, teamIds: g.teamIds.filter((id) => id !== teamId) })));
  };

  const addGroup = () => rebuild([...groups, { id: uid('p'), teamIds: [] }].filter((g, i, all) => g.teamIds.length || i === all.length - 1), advance);

  const addTeam = (groupId: string) => {
    const entry = adding[groupId];
    const names = [entry?.p1, entry?.p2].map((s) => s?.trim()).filter((s): s is string => !!s);
    if (!names.length) return;
    update((tt) => {
      const players = { ...tt.players };
      const members: Player[] = names.slice(0, 2).map((name) => {
        const p = { id: uid('pl'), name };
        players[p.id] = p;
        return p;
      });
      const team: Team = { id: uid('t'), name: teamDisplayName(members), playerIds: members.map((m) => m.id), divisionId: div.id, rating: averageRating(members) };
      const next: Tournament = {
        ...tt,
        players,
        teams: distinctTeamNames({ ...tt.teams, [team.id]: team }, players),
        divisions: tt.divisions.map((d) => (d.id === div.id ? { ...d, teamIds: [...d.teamIds, team.id] } : d)),
        updatedAt: Date.now(),
      };
      // Pool play under way: slot the team in without touching any scores.
      if (groupId !== 'all' && canAddLateTeam(next, div.id)) return addLateTeam(next, team.id, groupId);
      const target = groupsOf(div).map((g) => ({ ...g, teamIds: g.id === groupId ? [...g.teamIds, team.id] : g.teamIds }));
      return setDivisionPools(next, div.id, target.map((g) => ({ id: g.id === 'all' ? undefined : g.id, teamIds: g.teamIds })), advance);
    });
    setAdding((s) => ({ ...s, [groupId]: { p1: '', p2: '' } }));
  };

  return (
    <div className="card board">
      <div className="board-head">
        <div>
          <h2 style={{ margin: 0 }}>{div.name}</h2>
          <div className="small muted">
            {div.teamIds.length} teams · {groups.length} {groups.length === 1 ? 'group' : 'groups'}
            {picked ? ' · now tap the group to move it to' : ' · tap a team, then a group, to move it'}
          </div>
        </div>
        <div className="row">
          <label className="small bold">
            Advance from each group{' '}
            <select className="input" style={{ width: 'auto', display: 'inline-block', padding: '6px 10px' }} value={advance} onChange={(e) => rebuild(groups, Number(e.target.value))}>
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  Top {n}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-sm" onClick={addGroup}>
            <Plus size={14} /> Group
          </button>
        </div>
      </div>

      <div className="board-groups">
        {groups.map((g, gi) => (
          <div
            key={g.id}
            className={`board-group ${picked && !g.teamIds.includes(picked) ? 'target' : ''}`}
            onClick={() => picked && moveTo(picked, g.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData('text/plain');
              if (id) moveTo(id, g.id);
            }}
          >
            <div className="board-group-head">
              <b>Group {letter(gi)}</b>
              <span className="tiny muted">{g.teamIds.length} teams</span>
            </div>
            {g.teamIds.length > 0 && g.teamIds.length < 3 && <div className="tiny board-warn">Needs 3+ teams for a full schedule</div>}
            {g.teamIds.map((id) => {
              const team = t.teams[id];
              if (!team) return null;
              return (
                <div
                  key={id}
                  className={`board-team ${picked === id ? 'on' : ''}`}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', id)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPicked(picked === id ? null : id);
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="bold truncate">{team.name}</div>
                    <div className="tiny muted truncate">{team.playerIds.map((p) => t.players[p]?.name).join(' + ') || '—'}</div>
                  </div>
                  <button
                    className="btn btn-ghost btn-sm"
                    aria-label={`Remove ${team.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeTeam(id);
                    }}
                  >
                    <X size={14} />
                  </button>
                </div>
              );
            })}
            <div className="board-add" onClick={(e) => e.stopPropagation()}>
              <input
                className="input"
                placeholder="Player 1"
                value={adding[g.id]?.p1 ?? ''}
                onChange={(e) => setAdding((s) => ({ ...s, [g.id]: { p1: e.target.value, p2: s[g.id]?.p2 ?? '' } }))}
              />
              <input
                className="input"
                placeholder="Player 2"
                value={adding[g.id]?.p2 ?? ''}
                onChange={(e) => setAdding((s) => ({ ...s, [g.id]: { p1: s[g.id]?.p1 ?? '', p2: e.target.value } }))}
                onKeyDown={(e) => e.key === 'Enter' && addTeam(g.id)}
              />
              <button className="btn btn-sm" onClick={() => addTeam(g.id)}>
                <Plus size={14} /> Add team
              </button>
            </div>
          </div>
        ))}
      </div>

      <h3 style={{ margin: '18px 0 8px' }}>Bracket</h3>
      {rd && rd.matches.some((m) => m.m.stage !== 'pool' && m.m.stage !== 'rr') ? (
        <div className="board-bracket">
          <Bracket t={t} rd={rd} onOpen={() => {}} />
        </div>
      ) : (
        <div className="small muted">The bracket appears once there are at least two groups or two teams advancing.</div>
      )}
    </div>
  );
}
