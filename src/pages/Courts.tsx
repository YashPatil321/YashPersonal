import { useState } from 'react';
import { Play, Zap } from 'lucide-react';
import { slotTime } from '../lib/plan';
import type { ResolvedMatch } from '../lib/resolve';
import { callMatch, courtStatus, fillCourts, matchQueue, nextMatchForCourt, nextMatchToCall, unassignMatch, waitEstimates } from '../lib/actions';
import { teamName } from '../lib/tournament';
import { divisionName, MatchRow, stageLabel } from '../components/match';
import { MiniCourt } from '../components/MiniCourt';
import { minutesLabel } from '../components/ui';
import { useMatchDialog } from '../components/useMatchDialog';
import { useTournament } from '../state/store';

export function Courts() {
  const { t, resolved, canScore, isAdmin, update } = useTournament();
  const { open, dialog } = useMatchDialog();
  const [view, setView] = useState<'courts' | 'schedule'>('courts');
  const plannedOn = (court: string) =>
    resolved.ordered
      .filter((r) => r.m.plan?.court === court && r.m.status === 'pending')
      .sort((x, y) => x.m.plan!.slot - y.m.plan!.slot);
  const hasPlan = resolved.ordered.some((r) => r.m.plan);
  const courts = courtStatus(t, resolved);
  const queue = matchQueue(resolved);
  const next = nextMatchToCall(resolved);
  const laidOut = new Set((t.courtAreas ?? []).flatMap((a) => a.courts));
  const rest = t.courts.filter((c) => !laidOut.has(c));
  const areas = [
    ...(t.courtAreas ?? []).filter((a) => a.courts.some((c) => t.courts.includes(c))),
    ...(rest.length ? [{ name: t.courtAreas?.length ? 'Other courts' : 'Courts', courts: rest, divisionId: undefined as string | undefined }] : []),
  ];
  const waits = waitEstimates(t, resolved);
  const openCourts = courts.filter((c) => !c.match);
  const liveWithoutCourt = resolved.ordered.filter(
    (r) => r.m.status === 'live' && !r.done && (!r.m.court || !t.courts.includes(r.m.court)),
  );

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Court desk</div>
          <h1>Courts</h1>
          <div className="muted small">
            {courts.length - openCourts.length} of {courts.length} in play · {queue.length} match{queue.length === 1 ? '' : 'es'} waiting ·{' '}
            <a href="#/matches">All matches</a>
          </div>
        </div>
        {canScore && (
          <div className="row">
            <label className="check small" title="When a match finishes, automatically send the next match to that court">
              <input
                type="checkbox"
                checked={t.settings.autoCall}
                onChange={(e) =>
                  update((tt) => ({ ...tt, settings: { ...tt.settings, autoCall: e.target.checked }, updatedAt: Date.now() }))
                }
              />
              Auto-call next match
            </label>
            {isAdmin && (
              <a className="btn" href="#/admin">
                Edit courts
              </a>
            )}
            <button className="btn btn-primary" disabled={!openCourts.length || !next} onClick={() => update(fillCourts)}>
              <Zap size={16} /> Fill open courts
            </button>
          </div>
        )}
      </div>

      {hasPlan && (
        <div className="segmented court-view" role="tablist">
          <button role="tab" aria-selected={view === 'courts'} className={view === 'courts' ? 'on' : ''} onClick={() => setView('courts')}>
            Courts now
          </button>
          <button role="tab" aria-selected={view === 'schedule'} className={view === 'schedule' ? 'on' : ''} onClick={() => setView('schedule')}>
            Full schedule
          </button>
        </div>
      )}
      {view === 'schedule' && hasPlan ? (
        <ScheduleGrid t={t} areas={areas} ordered={resolved.ordered} onOpen={open} />
      ) : (
      <>
      {areas.map((area) => (
      <div key={area.name} className={`court-area ${areas.length > 1 ? 'laid-out' : ''}`}>
      {areas.length > 1 && (
        <div className="section-title court-area-title">
          <h2>{area.name}</h2>
          {area.divisionId && <span className="muted small">{divisionName(t, area.divisionId)} first</span>}
        </div>
      )}
      <div className="grid grid-courts">
        {courts.filter((c) => area.courts.includes(c.court)).map(({ court, match }) => {
          const next = nextMatchForCourt(t, resolved, court);
          return (
          <MiniCourt
            key={court}
            t={t}
            court={court}
            match={match}
            meta={
              match ? (
                <>
                  <span className="match-no">M{match.m.number}</span>
                  <span className="truncate">
                    {t.divisions.length > 1 ? `${divisionName(t, match.m.divisionId)} · ` : ''}
                    {stageLabel(t, match.m)}
                    {match.m.games.length > 1 ? ` · Game ${match.m.games.length}` : ''}
                  </span>
                </>
              ) : next ? (
                <span className="truncate">
                  Next up: <b>M{next.m.number}</b> {teamName(t, next.a as string)} vs {teamName(t, next.b as string)}
                </span>
              ) : (
                <span>No match ready right now</span>
              )
            }
          >
            {canScore && match && (
              <div className="row">
                <a className="btn btn-dark btn-sm" href={`#/score/${match.m.id}`}>
                  <Play size={14} /> Keep score
                </a>
                <button className="btn btn-sm" onClick={() => open(match)}>
                  Enter final
                </button>
                <button
                  className="btn btn-sm btn-ghost"
                  title="Send this match back to the queue"
                  onClick={() => update((tt) => unassignMatch(tt, match.m.id))}
                >
                  Unassign
                </button>
              </div>
            )}
            {canScore && !match && next && (
              <button className="btn btn-primary btn-block" onClick={() => update((tt) => callMatch(tt, next.m.id, court))}>
                Call M{next.m.number} to {court}
              </button>
            )}
            {!canScore && match && (
              <button className="btn btn-sm" onClick={() => open(match)}>
                Match details
              </button>
            )}
            <ComingUp t={t} list={plannedOn(court).filter((r) => r.m.id !== match?.m.id).slice(0, 3)} onOpen={open} />
          </MiniCourt>
          );
        })}
      </div>
      </div>
      ))}
      </>
      )}

      {liveWithoutCourt.length > 0 && (
        <>
          <div className="section-title">
            <h2>In progress, no court</h2>
          </div>
          <div className="card list-card">
            {liveWithoutCourt.map((r) => (
              <MatchRow key={r.m.id} t={t} r={r} onOpen={open} />
            ))}
          </div>
        </>
      )}

      {view === 'courts' && (
      <>
      <div className="section-title">
        <h2>Up next</h2>
        <span className="muted small">In play order. Teams still on court are skipped automatically.</span>
      </div>
      {queue.length === 0 ? (
        <div className="card empty">Nothing waiting. Matches show up here once both teams are known.</div>
      ) : (
        <div className="card list-card">
          {queue.map((q) => (
            <MatchRow
              key={q.r.m.id}
              t={t}
              r={q.r}
              onOpen={open}
              right={
                <>
                  {q.blocked ? (
                    <span className="tiny muted">Team on court</span>
                  ) : (
                    <span className="tiny bold">{minutesLabel(waits.get(q.r.m.id))}</span>
                  )}
                  {canScore && openCourts.length > 0 && (
                    <select
                      className="input"
                      style={{ padding: '4px 8px', fontSize: '0.8rem', width: 'auto', borderRadius: 9 }}
                      value=""
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        const court = e.target.value;
                        if (court) update((tt) => callMatch(tt, q.r.m.id, court));
                      }}
                    >
                      <option value="">Call to…</option>
                      {openCourts.map((c) => (
                        <option key={c.court} value={c.court}>
                          {c.court}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              }
            />
          ))}
        </div>
      )}
      </>
      )}
      {dialog}
    </>
  );
}

/** The next planned games on one court. */
function ComingUp({ t, list, onOpen }: { t: Parameters<typeof teamName>[0]; list: ResolvedMatch[]; onOpen: (r: ResolvedMatch) => void }) {
  if (!list.length) return null;
  return (
    <div className="coming-up">
      <div className="tiny bold muted">Coming up here</div>
      {list.map((r) => (
        <button key={r.m.id} className="coming-row" onClick={() => onOpen(r)}>
          <span className="coming-time">{slotTime(t, r.m.plan!.slot)}</span>
          <span className="truncate">
            {teamName(t, r.a as string)} <span className="muted">vs</span> {teamName(t, r.b as string)}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Every planned game: one row per time, one column per court, grouped by area. */
function ScheduleGrid({
  t,
  areas,
  ordered,
  onOpen,
}: {
  t: Parameters<typeof teamName>[0];
  areas: Array<{ name: string; courts: string[]; divisionId?: string }>;
  ordered: ResolvedMatch[];
  onOpen: (r: ResolvedMatch) => void;
}) {
  const planned = ordered.filter((r) => r.m.plan);
  const slots = [...new Set(planned.map((r) => r.m.plan!.slot))].sort((a, b) => a - b);
  const at = new Map(planned.map((r) => [`${r.m.plan!.slot}|${r.m.plan!.court}`, r]));
  const cols = areas.flatMap((a) => a.courts);
  return (
    <div className="card schedule-card">
      <div className="schedule-scroll">
        <table className="schedule-grid">
          <thead>
            <tr>
              <th />
              {areas.map((a) => (
                <th key={a.name} colSpan={a.courts.length} className="area-head">
                  {a.name}
                  {a.divisionId ? <span className="muted"> · {t.divisions.find((d) => d.id === a.divisionId)?.name}</span> : null}
                </th>
              ))}
            </tr>
            <tr>
              <th>Time</th>
              {cols.map((c) => (
                <th key={c}>{c.replace(/^Court\s*/i, '')}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slots.map((slot) => (
              <tr key={slot}>
                <th className="time">{slotTime(t, slot)}</th>
                {cols.map((c) => {
                  const r = at.get(`${slot}|${c}`);
                  if (!r) return <td key={c} className="empty" />;
                  const done = r.m.status === 'final';
                  return (
                    <td key={c} className={`${done ? 'done' : ''} ${r.m.status === 'live' ? 'live' : ''}`} onClick={() => onOpen(r)}>
                      <div className="truncate">{teamName(t, r.a as string)}</div>
                      <div className="truncate">{teamName(t, r.b as string)}</div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="tiny muted" style={{ marginTop: 8 }}>
        Group games. Times are approximate: a game starts when its court and both teams are free. Playoff courts are assigned when the
        games are ready.
      </div>
    </div>
  );
}
