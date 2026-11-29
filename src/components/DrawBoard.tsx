import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { addLateTeam, advanceOf, canAddLateTeam, setDivisionPools } from '../lib/generate';
import { uid } from '../lib/ids';
import { averageRating, distinctTeamNames, teamDisplayName } from '../lib/registrations';
import type { Division, Player, ScoringRules, Team, Tournament } from '../lib/types';
import { useStore } from '../state/store';
import { Bracket } from './Bracket';

type Group = { id: string; teamIds: string[]; advance?: number };
type Picked = { teamId: string; divisionId: string } | null;

/** Groups as the board shows them: a round-robin division is one big group. */
function groupsOf(div: Division): Group[] {
  if (div.settings.format === 'pools_playoff' && div.pools.length)
    return div.pools.map((p) => ({ id: p.id, teamIds: p.teamIds.slice(), advance: div.settings.advanceByPool?.[p.id] }));
  return [{ id: 'all', teamIds: div.teamIds.slice() }];
}
const toPools = (groups: Group[]) => groups.map((g) => ({ id: g.id === 'all' ? undefined : g.id, teamIds: g.teamIds, advance: g.advance }));
const playedIn = (t: Tournament, divisionId: string) => Object.values(t.matches).some((m) => m.divisionId === divisionId && m.status !== 'pending');

/**
 * The organizer's visual draw: every division's groups as columns of team cards,
 * with the bracket those groups feed underneath. Tap a team, then any group (in any
 * division) to move it, or drag on a computer. Each group sets how many advance;
 * each division sets its playoff format and scoring.
 */
export function DrawBoard() {
  const { t, resolved, update } = useStore();
  const [picked, setPicked] = useState<Picked>(null);
  /** Empty groups the organizer added, waiting for teams (division id -> group ids). */
  if (!t || !resolved) return null;

  /** Once a team lands in an empty group it's a real group, so stop tracking it as empty. */
  const clean = (x: Tournament): Tournament =>
    x.emptyGroups
      ? { ...x, emptyGroups: Object.fromEntries(Object.entries(x.emptyGroups).map(([d, ids]) => [d, ids.filter((id) => !x.divisions.some((dv) => dv.pools.some((p) => p.id === id)))])) }
      : x;
  const save = (fn: (x: Tournament) => Tournament) => update((x) => clean(fn(x)));

  /** Real groups plus any empty ones still waiting for a team. */
  const boardGroups = (div: Division): Group[] => {
    const real = groupsOf(div);
    const have = new Set(real.flatMap((g) => (g.teamIds.length ? [g.id] : [])));
    return [...real, ...(t.emptyGroups?.[div.id] ?? []).filter((id) => !have.has(id)).map((id) => ({ id, teamIds: [] }))];
  };
  const [fresh, setFresh] = useState<string | null>(null);
  const addEmpty = (divisionId: string) => {
    const id = uid('p');
    update((tt) => ({ ...tt, emptyGroups: { ...tt.emptyGroups, [divisionId]: [...(tt.emptyGroups?.[divisionId] ?? []), id] }, updatedAt: Date.now() }));
    setFresh(id);
  };
  const dropEmpty = (divisionId: string, groupId: string) =>
    update((tt) => ({ ...tt, emptyGroups: { ...tt.emptyGroups, [divisionId]: (tt.emptyGroups?.[divisionId] ?? []).filter((id) => id !== groupId) }, updatedAt: Date.now() }));

  /** Move a team to a group, possibly in another division. */
  const move = (teamId: string, toDivisionId: string, toGroupId: string) => {
    const from = t.divisions.find((d) => d.teamIds.includes(teamId));
    const to = t.divisions.find((d) => d.id === toDivisionId);
    setPicked(null);
    if (!from || !to) return;
    if (from.id === to.id && boardGroups(from).find((g) => g.teamIds.includes(teamId))?.id === toGroupId) return;
    const touched = [...new Set([from.id, to.id])].filter((id) => playedIn(t, id)).map((id) => t.divisions.find((d) => d.id === id)!.name);
    if (touched.length && !window.confirm(`Games have been played in ${touched.join(' and ')}. Moving this team clears those scores. Continue?`)) return;
    save((tt) => {
      const src = tt.divisions.find((d) => d.id === from.id)!;
      let next: Tournament = tt;
      if (src.id === to.id) {
        const groups = boardGroups(src).map((g) => ({ ...g, teamIds: g.id === toGroupId ? [...g.teamIds.filter((id) => id !== teamId), teamId] : g.teamIds.filter((id) => id !== teamId) }));
        return setDivisionPools(next, src.id, toPools(groups), src.settings.advancePerPool);
      }
      next = setDivisionPools(next, src.id, toPools(groupsOf(src).map((g) => ({ ...g, teamIds: g.teamIds.filter((id) => id !== teamId) }))), src.settings.advancePerPool);
      next = { ...next, teams: { ...next.teams, [teamId]: { ...next.teams[teamId], divisionId: to.id } } };
      const dst = next.divisions.find((d) => d.id === to.id)!;
      const groups = boardGroups(dst).map((g) => ({ ...g, teamIds: g.id === toGroupId ? [...g.teamIds, teamId] : g.teamIds }));
      return setDivisionPools(next, dst.id, toPools(groups), dst.settings.advancePerPool);
    });
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      {picked && (
        <div className="alert small board-picked">
          Moving <b>{t.teams[picked.teamId]?.name}</b>: tap any group, in any division. <button className="btn btn-sm btn-ghost" onClick={() => setPicked(null)}>Cancel</button>
        </div>
      )}
      {t.divisions.map((div) => (
        <DivisionBoard key={div.id} t={t} div={div} groups={boardGroups(div)} fresh={fresh} addEmpty={() => addEmpty(div.id)} dropEmpty={(id) => dropEmpty(div.id, id)} update={save} rd={resolved.divisions[div.id]} picked={picked} setPicked={setPicked} move={move} />
      ))}
    </div>
  );
}

function DivisionBoard({
  t,
  div,
  groups,
  fresh,
  addEmpty,
  dropEmpty,
  rd,
  update,
  picked,
  setPicked,
  move,
}: {
  t: Tournament;
  div: Division;
  groups: Group[];
  fresh: string | null;
  addEmpty: () => void;
  dropEmpty: (groupId: string) => void;
  rd: Parameters<typeof Bracket>[0]['rd'] | undefined;
  update: (fn: (t: Tournament) => Tournament) => void;
  picked: Picked;
  setPicked: (p: Picked) => void;
  move: (teamId: string, divisionId: string, groupId: string) => void;
}) {
  const [adding, setAdding] = useState<Record<string, { p1: string; p2: string }>>({});
  const freshRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (fresh && groups.some((g) => g.id === fresh)) freshRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [fresh, groups.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const started = playedIn(t, div.id);
  const advance = div.settings.advancePerPool || 2;
  const letter = (i: number) => String.fromCharCode(65 + i);
  const s = div.settings;

  /** Rebuild this division's groups and bracket (asks first if games have been played). */
  const rebuild = (next: Group[], adv = advance, settingsPatch: Partial<Division['settings']> = {}) => {
    if (started && !window.confirm(`Games have already been played in ${div.name}. This clears its scores. Continue?`)) return;
    update((tt) => {
      const withSettings = { ...tt, divisions: tt.divisions.map((d) => (d.id === div.id ? { ...d, settings: { ...d.settings, ...settingsPatch } } : d)) };
      return setDivisionPools(withSettings, div.id, toPools(next), adv);
    });
  };

  /** Scoring changes don't touch the schedule or any score. */
  const setScoring = (key: 'scoring' | 'finalsScoring', patch: Partial<ScoringRules>) =>
    update((tt) => ({
      ...tt,
      divisions: tt.divisions.map((d) =>
        d.id === div.id ? { ...d, settings: { ...d.settings, [key]: { ...(d.settings[key] ?? d.settings.scoring), ...patch } } } : d,
      ),
      updatedAt: Date.now(),
    }));

  const removeTeam = (teamId: string) => {
    if (!window.confirm(`Take ${t.teams[teamId]?.name} out of ${div.name}?`)) return;
    rebuild(groups.map((g) => ({ ...g, teamIds: g.teamIds.filter((id) => id !== teamId) })));
  };

  /** A new empty group: tap (or drag) teams into it. */
  const addGroup = () => addEmpty();

  /** Drop the last group; its teams go to the smallest remaining groups. */
  const removeGroup = () => {
    const empty = [...groups].reverse().find((g) => !g.teamIds.length);
    if (empty) return dropEmpty(empty.id);
    if (groups.length < 2) return;
    const next = groups.slice(0, -1).map((g) => ({ ...g, teamIds: g.teamIds.slice() }));
    for (const id of groups[groups.length - 1].teamIds) {
      next.reduce((a, b) => (b.teamIds.length < a.teamIds.length ? b : a)).teamIds.push(id);
    }
    rebuild(next, advance);
  };

  const addTeam = (groupId: string) => {
    const entry = adding[groupId];
    const names = [entry?.p1, entry?.p2].map((x) => x?.trim()).filter((x): x is string => !!x);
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
      const real = div.pools.some((p) => p.id === groupId);
      if (real && canAddLateTeam(next, div.id)) return addLateTeam(next, team.id, groupId);
      const target = groups.map((g) => ({ ...g, teamIds: g.id === groupId ? [...g.teamIds, team.id] : g.teamIds }));
      return setDivisionPools(next, div.id, toPools(target), advance);
    });
    setAdding((x) => ({ ...x, [groupId]: { p1: '', p2: '' } }));
  };

  const groupAdvance = (g: Group) => advanceOf(s, { id: g.id, name: '', teamIds: g.teamIds });
  const qualifiers = groups.reduce((n, g) => n + (g.teamIds.length ? groupAdvance(g) : 0), 0);
  const isPicked = (id: string) => picked?.teamId === id;

  return (
    <div className="card board">
      <div className="board-head">
        <div>
          <h2 style={{ margin: 0 }}>{div.name}</h2>
          <div className="small muted">
            {div.teamIds.length} teams · {groups.length} {groups.length === 1 ? 'group' : 'groups'} · {qualifiers} to the bracket
          </div>
        </div>
        <div className="row">
          <label className="small bold">
            Every group: top{' '}
            <select className="input board-select" value={advance} onChange={(e) => rebuild(groups.map((g) => ({ ...g, advance: undefined })), Number(e.target.value))}>
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {groups.length > 1 && (
            <button className="btn btn-sm" onClick={removeGroup}>
              − Group
            </button>
          )}
          <button className="btn btn-sm btn-primary" onClick={addGroup}>
            <Plus size={14} /> Add a group
          </button>
        </div>
      </div>

      <div className="board-options">
        <label>
          Playoffs
          <select className="input board-select" value={s.playoffFormat} onChange={(e) => rebuild(groups, advance, { playoffFormat: e.target.value as Division['settings']['playoffFormat'] })}>
            <option value="single_elim">Single elimination</option>
            <option value="double_elim">Double elimination</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={s.thirdPlaceMatch} onChange={(e) => rebuild(groups, advance, { thirdPlaceMatch: e.target.checked })} />
          3rd-place match
        </label>
        <label>
          Group games to
          <select className="input board-select" value={s.scoring.pointsToWin} onChange={(e) => setScoring('scoring', { pointsToWin: Number(e.target.value) })}>
            {[7, 9, 11, 15, 21].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label>
          Group games
          <select className="input board-select" value={s.scoring.bestOf} onChange={(e) => setScoring('scoring', { bestOf: Number(e.target.value) })}>
            <option value={1}>1 game</option>
            <option value={3}>Best of 3</option>
          </select>
        </label>
        <label>
          Semis &amp; final
          <select
            className="input board-select"
            value={`${(s.finalsScoring ?? s.scoring).bestOf}-${(s.finalsScoring ?? s.scoring).pointsToWin}`}
            onChange={(e) => {
              const [bestOf, pointsToWin] = e.target.value.split('-').map(Number);
              setScoring('finalsScoring', { bestOf, pointsToWin });
            }}
          >
            {[1, 3].flatMap((b) =>
              [11, 15, 21].map((p) => (
                <option key={`${b}-${p}`} value={`${b}-${p}`}>
                  {b === 1 ? '1 game' : 'Best of 3'} to {p}
                </option>
              )),
            )}
          </select>
        </label>
      </div>

      <div className="board-groups">
        {groups.map((g, gi) => (
          <div
            key={g.id}
            ref={g.id === fresh ? freshRef : undefined}
            className={`board-group ${g.id === fresh && !g.teamIds.length ? 'fresh' : ''} ${picked && !g.teamIds.includes(picked.teamId) ? 'target' : ''}`}
            onClick={() => picked && move(picked.teamId, div.id, g.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData('text/plain');
              if (id) move(id, div.id, g.id);
            }}
          >
            <div className="board-group-head">
              <b>{groups.length === 1 && g.id === 'all' ? 'All teams' : `Group ${letter(gi)}`}</b>
              <span className="tiny muted">{g.teamIds.length} teams</span>
            </div>
            {g.teamIds.length > 0 && (
              <label className="tiny bold board-adv" onClick={(e) => e.stopPropagation()}>
                Top{' '}
                <select
                  className="input board-select"
                  value={groupAdvance(g)}
                  onChange={(e) => rebuild(groups.map((x) => (x.id === g.id ? { ...x, advance: Number(e.target.value) } : x)), advance)}
                >
                  {Array.from({ length: Math.max(1, g.teamIds.length) }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>{' '}
                advance
              </label>
            )}
            {g.teamIds.length > 0 && g.teamIds.length < 3 && <div className="tiny board-warn">Needs 3+ teams for a full schedule</div>}
            {g.teamIds.length === 0 && (
              <div className="board-empty tiny muted">
                Empty group. Tap a team, then tap here (or drag it in).{' '}
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    dropEmpty(g.id);
                  }}
                >
                  Remove group
                </button>
              </div>
            )}
            {g.teamIds.map((id) => {
              const team = t.teams[id];
              if (!team) return null;
              return (
                <div
                  key={id}
                  className={`board-team ${isPicked(id) ? 'on' : ''}`}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', id)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPicked(isPicked(id) ? null : { teamId: id, divisionId: div.id });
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
                onChange={(e) => setAdding((x) => ({ ...x, [g.id]: { p1: e.target.value, p2: x[g.id]?.p2 ?? '' } }))}
              />
              <input
                className="input"
                placeholder="Player 2"
                value={adding[g.id]?.p2 ?? ''}
                onChange={(e) => setAdding((x) => ({ ...x, [g.id]: { p1: x[g.id]?.p1 ?? '', p2: e.target.value } }))}
                onKeyDown={(e) => e.key === 'Enter' && addTeam(g.id)}
              />
              <button className="btn btn-sm" onClick={() => addTeam(g.id)}>
                <Plus size={14} /> Add team
              </button>
            </div>
          </div>
        ))}
        <button type="button" className="board-group board-new" onClick={addGroup}>
          <Plus size={22} />
          <b>Add a group</b>
          <span className="tiny muted">Then tap teams to move them in</span>
        </button>
      </div>

      <h3 style={{ margin: '18px 0 8px' }}>Bracket</h3>
      {rd && rd.matches.some((m) => m.m.stage !== 'pool' && m.m.stage !== 'rr') ? (
        <div className="board-bracket">
          <Bracket t={t} rd={rd} onOpen={() => {}} />
        </div>
      ) : (
        <div className="small muted">The bracket appears once at least two teams advance.</div>
      )}
    </div>
  );
}
