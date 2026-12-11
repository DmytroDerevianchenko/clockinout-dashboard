// Quick look: every job somebody is clocked in on right now — who is there
// (one small figure per person, five at most, then "+"), the job with first
// names under it, and what the job has cost in labour so far.
//
// THE COST IS LIVE, and costs nothing to keep live. The server answers once a
// minute with three numbers per job:
//     cost              on the books — finished shifts, with what payroll added
//     running_cost      what the open shifts have earned up to that answer
//     running_per_hour  how fast that grows (the rates of the people working)
// and in between the page does the arithmetic itself:
//     cost + running_cost + running_per_hour × time since the answer
// Time is read from performance.now(), which never jumps when the computer's
// clock is corrected. With no fresh answer the figure stops growing after
// five minutes rather than inventing money from an old one.
// It is an estimate of wages: overtime and the employer's CPP/EI arrive with
// the pay run; when a shift ends the real number replaces it.
//
// Twin: the phones' main screen (Android ui/design/QuickLook.kt).
import { useEffect, useRef, useState } from 'react';
import { statsApi, type QuickLookJob, type QuickLookReply } from '../api/stats';
import { useAuth } from '../auth';
import { rowOpens } from './rowClick';
import { JobStatsDialog } from './StatsDialog';
import { tx, lang } from '../i18n';

const MAX_FIGURES = 5;
const wholeDollars = (v: number) => `$${Math.round(v).toLocaleString(lang())}`;

/** One head-and-shoulders per person, overlapping; people on a break stand last, in the caution colour. */
function Figures({ count, onBreak }: { count: number; onBreak: number }) {
    const shown = Math.min(count, MAX_FIGURES);
    // The LAST figures shown are the ones on a break — also when the crew is larger than the five
    // drawn (6 people, 1 on a break → 4 live + 1 caution), so a break is never hidden behind the "+".
    const working = shown - Math.min(onBreak, shown);
    const width = shown ? 11 + 7 * (shown - 1) : 0;
    return (
        <span className="ql-figures">
            <svg width={width + 2} height={18} viewBox={`-1 -1 ${width + 2} 18`} aria-hidden="true">
                {Array.from({ length: shown }, (_, i) => (
                    <g key={i} className="ql-figure" style={{ animationDelay: `${i * 55}ms`, color: i < working ? 'var(--live)' : 'var(--caution)' }} transform={`translate(${i * 7} 0)`}>
                        <g>
                            <circle cx={5.5} cy={3.6} r={2.6} />
                            <path d="M0 16V12.7A5.5 5.5 0 0 1 11 12.7V16Z" />
                        </g>
                    </g>
                ))}
            </svg>
            {count > MAX_FIGURES && <span className="faint small">+</span>}
        </span>
    );
}

/** The card itself — no fetching, so the styleguide can show it with sample data. */
export function QuickLookView({ reply, hoursSinceAnswer, onOpen }: { reply: QuickLookReply; hoursSinceAnswer: number; onOpen: (job: QuickLookJob) => void }) {
    if (!reply.jobs.length) return null;       // "nobody is clocked in" is already said by the card below
    return (
        <div className="card card-flush">
            <div className="eyebrow ql-head"><span><span className="dot live" />{tx("Working now, by job")}</span><span>{tx("Labour cost so far · live")}</span></div>
            <table className="table table-hover ql-table">
                <tbody>
                    {reply.jobs.map(job => {
                        const names = job.people.map(p => p.first_name || p.full_name).filter(Boolean);
                        const cost = job.cost + (job.running_cost ?? 0) + (job.running_per_hour ?? 0) * hoursSinceAnswer;
                        const spent = job.budget > 0 ? cost / job.budget : 0;
                        return (
                            <tr key={job.job_id} className="row-click" {...rowOpens(() => onOpen(job))}>
                                <td className="ql-people"><Figures count={job.people.length} onBreak={job.people.filter(p => p.on_break).length} /></td>
                                <td>
                                    <strong>{job.job_name}</strong>
                                    <div className="faint small">{names.slice(0, 4).join(', ')}{names.length > 4 ? ` +${names.length - 4}` : ''}</div>
                                </td>
                                <td className="ql-cost">
                                    <div className="ql-amount">{wholeDollars(cost)}{job.budget > 0 && <span className="faint small"> / {wholeDollars(job.budget)}</span>}</div>
                                    {job.budget > 0 && <div className="ql-bar"><i className={spent >= 1 ? 'danger' : spent >= 0.9 ? 'caution' : ''} style={{ width: `${Math.min(100, spent * 100)}%` }} /></div>}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

export default function QuickLook() {
    const { session, org } = useAuth();
    const [reply, setReply] = useState<QuickLookReply | null>(null);
    const answeredAt = useRef(0);                 // performance.now() when the answer on screen arrived
    const [now, setNow] = useState(() => performance.now());
    const [statsFor, setStatsFor] = useState<number | null>(null);

    // Asked on arrival, once a minute while the tab is in front, and the moment it comes back to the front.
    useEffect(() => {
        if (!session || !org) return;
        let cancelled = false;
        setReply(null);
        const ask = () => {
            if (document.visibilityState !== 'visible') return;
            statsApi.quickLook(org.organization_id)
                .then(r => { if (!cancelled) { answeredAt.current = performance.now(); setNow(performance.now()); setReply(r); } })
                .catch(() => { /* not an admin, or no connection: the card simply is not there / keeps its last answer */ });
        };
        ask();
        const every = window.setInterval(ask, 60000);
        document.addEventListener('visibilitychange', ask);
        return () => { cancelled = true; window.clearInterval(every); document.removeEventListener('visibilitychange', ask); };
    }, [session, org]);

    // The live figure: re-read the clock every two seconds, only while somebody is earning.
    const earning = !!reply?.jobs.some(j => (j.running_per_hour ?? 0) > 0);
    useEffect(() => {
        if (!earning) return;
        const t = window.setInterval(() => { if (document.visibilityState === 'visible') setNow(performance.now()); }, 2000);
        return () => window.clearInterval(t);
    }, [earning]);

    if (!reply) return null;
    const hoursSinceAnswer = Math.min(Math.max(0, now - answeredAt.current), 5 * 60000) / 3600000;
    return (
        <>
            <QuickLookView reply={reply} hoursSinceAnswer={hoursSinceAnswer} onOpen={job => setStatsFor(job.job_id)} />
            {statsFor != null && <JobStatsDialog jobId={statsFor} onClose={() => setStatsFor(null)} />}
        </>
    );
}
