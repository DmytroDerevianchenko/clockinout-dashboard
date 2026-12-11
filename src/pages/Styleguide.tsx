// DEV ONLY (never routed in a production build): every piece of the design
// kit on one page, with made-up data, so the look can be checked — Light,
// Dark and Book — without signing in. Open http://localhost:5173/styleguide.
// If a class is restyled in index.css, this page is where to look first.
import { useState } from 'react';
import { NAV, NAV_ICONS, initialsOf } from '../layout/Shell';
import Dialog, { SaveFooter } from '../components/Dialog';
import ThemeSwitch from '../components/ThemeSwitch';
import LangSwitch from '../components/LangSwitch';
import { PlanCardView } from '../components/PlanCard';
import { QuickLookView } from '../components/QuickLook';
import { PeriodBody } from './Remittances';
import type { RemitPeriod } from '../api/payroll';

// Sample month for the CRA remittance preview (two pays, two people on the first).
const A = (gross: number, tax: number, cpp: number, ei: number) => {
    const eiEmployer = Math.round(ei * 140) / 100, employeeTotal = Math.round((tax + cpp + ei) * 100) / 100, employerTotal = Math.round((cpp + eiEmployer) * 100) / 100;
    return { gross, tax, cppEmployee: cpp, cppEmployer: cpp, cpp2Employee: 0, cpp2Employer: 0, eiEmployee: ei, eiEmployer, employeeTotal, employerTotal, total: Math.round((employeeTotal + employerTotal) * 100) / 100 };
};
const SAMPLE_REMIT: RemitPeriod = {
    key: '2026-11', year: 2026, month: 11, quarter: null, from: '2026-11-01', to: '2026-11-30', dueDate: '2026-12-15', isOpen: false,
    ...A(5080, 598.72, 278.23, 82.8), grossPayroll: 5080, employeesInLastPay: 1, lastPayDate: '2026-11-20',
    notRunYet: [{ payPeriodId: 9, startDate: '2026-11-16', endDate: '2026-11-29', payDate: '2026-12-04', people: 2 }],
    payPeriods: [
        { payPeriodId: 1, startDate: '2026-10-19', endDate: '2026-11-01', payDate: '2026-11-06', ...A(3040, 336.86, 164.86, 49.55),
          people: [{ userId: 1, fullName: 'Alex Rivera', ...A(2040, 261.86, 113.37, 33.25) }, { userId: 2, fullName: 'Sam Okafor', ...A(1000, 75, 51.49, 16.3) }] },
        { payPeriodId: 2, startDate: '2026-11-02', endDate: '2026-11-15', payDate: '2026-11-20', ...A(2040, 261.86, 113.37, 33.25),
          people: [{ userId: 1, fullName: 'Alex Rivera', ...A(2040, 261.86, 113.37, 33.25) }] },
    ],
};
import RowMenu from '../components/Menu';
import { rowOpens } from '../components/rowClick';
import AddressSearch, { type FoundAddress } from '../components/AddressSearch';
import MapView from '../components/MapView';
import { useToast } from '../components/Toast';
import { SkeletonCards, SkeletonList, SkeletonRecord, SkeletonTable } from '../components/Skeleton';

const CREW = [
    { name: 'Alex Rivera', type: 'Full-time', rate: '$32.00/h', week: 38.5, cap: 44, bal: '$1,240.00', owe: true, live: true, job: 'Maple Ridge – Lot 12' },
    { name: 'Noor Haddad', type: 'Full-time', rate: '$29.00/h', week: 41.2, cap: 44, bal: 'settled', owe: false, live: true, job: 'Closson' },
    { name: 'Priya Nair', type: 'Contractor', rate: '$34.00/h', week: 45.0, cap: 44, bal: '−$200.00', owe: false, live: false, job: '' },
    { name: 'Liam Chen', type: 'Casual', rate: '$30.00/h', week: 12.0, cap: 44, bal: '$310.50', owe: true, live: false, job: '' },
];
const PERIODS = [
    { label: 'Nov 2 – Nov 15, 2026', gross: 4120.0, net: 3310.4, paid: 0 },
    { label: 'Oct 19 – Nov 1, 2026', gross: 9812.4, net: 7604.11, paid: 6000 },
    { label: 'Oct 5 – Oct 18, 2026', gross: 9104.0, net: 7011.8, paid: 7011.8 },
];
const usd = (v: number) => `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function Styleguide() {
    const toast = useToast();
    const [dialog, setDialog] = useState(false);
    const [loading, setLoading] = useState(false);
    const [found, setFound] = useState<FoundAddress | null>(null);
    const [pin, setPin] = useState({ lat: 43.6712, lon: -79.4489 });
    const [active, setActive] = useState('/');
    return (
        <div className="shell">
            <aside className="sidebar">
                <div className="brand"><img className="brand-mark" src="/favicon.svg" alt="" /><div className="brand-name">ClockInOut</div></div>
                {NAV.map(n => (
                    <a key={n.to} href="#" onClick={e => { e.preventDefault(); setActive(n.to); }} className={'nav-link' + (active === n.to ? ' active' : '')}>{NAV_ICONS[n.icon]}{n.label}</a>
                ))}
                <div className="prefs"><ThemeSwitch /><LangSwitch /></div>
                <div className="sidebar-foot">
                    <div className="avatar">{initialsOf('Demo Owner')}</div>
                    <div className="sidebar-who"><strong>Demo Owner</strong><button className="signout">Sign out</button></div>
                </div>
            </aside>
            <main className="main">
                <div className="topbar">
                    <h1>Demo Crew Ontario</h1>
                    <label className="org-switch"><select defaultValue="1"><option value="1">Demo Crew Ontario</option><option value="2">Demo Crew West</option></select></label>
                </div>

                {/* ── Schedule ── */}
                <div className="week-grid" style={{ marginBottom: 14 }}>
                    {['Mon 16', 'Tue 17', 'Wed 18', 'Thu 19', 'Fri 20', 'Sat 21', 'Sun 22'].map((d, i) => (
                        <section key={d} className={'day' + (i === 2 ? ' today' : '')}>
                            <header className="day-head"><span>{d.split(' ')[0]} <strong>{d.split(' ')[1]}</strong></span><button className="btn btn-sm btn-icon">+</button></header>
                            {i < 5 ? <>
                                <button className="plan"><span className="plan-time">7:00 AM – 3:30 PM</span><strong>Alex Rivera</strong><span className="faint small">Maple Ridge – Lot 12</span><span className="plan-tags">{i === 0 && <span className="pill live">On time</span>}{i === 1 && <span className="pill danger">12 min late</span>}</span></button>
                                {i % 2 === 0 && <button className="plan draft"><span className="plan-time">7:00 AM – 3:30 PM</span><strong>{i === 4 ? 'Open slot' : 'Noor Haddad'}</strong><span className="faint small">Closson</span><span className="plan-tags"><span className="pill caution">Draft</span></span></button>}
                            </> : <div className="day-empty">—</div>}
                        </section>
                    ))}
                </div>
                <div className="chips" style={{ marginBottom: 14 }}><button className="chip on">Mon 16</button><button className="chip on">Tue 17</button><button className="chip">Sat 21</button><button className="chip on">Alex Rivera</button><button className="chip">Open slot</button></div>

                {/* ── CRA remittance: one month, open ── */}
                <div className="card card-flush period open" style={{ marginBottom: 14 }}>
                    <button className="period-head">
                        <div><strong>November 2026</strong><div className="faint small">Due Dec 15, 2026 · 2 pays</div></div>
                        <div className="period-right"><div className="period-sums"><span><em>Remit</em>$1,353.90</span></div><span className="pill caution">in 25 days</span><span className="period-chev" aria-hidden="true">›</span></div>
                    </button>
                    <PeriodBody p={SAMPLE_REMIT} copy={() => {}} />
                </div>
                <div className="card card-flush period open" style={{ marginBottom: 14 }}>
                    <div className="remit-line">
                        <div><strong>This pay adds $568.40 to the CRA remittance for November 2026</strong><span className="faint small"> · due Dec 15, 2026</span>
                            <div className="faint small">Income tax $261.86 · CPP $113.37 + $113.37 · EI $33.25 + $46.55 <span className="faint">(employee + employer)</span></div></div>
                        <button className="btn btn-sm">See the month</button>
                    </div>
                </div>

                {/* ── Quick look (Home) ── */}
                <QuickLookView hoursSinceAnswer={0.02} onOpen={() => {}} reply={{ people: 9, jobs: [
                    { job_id: 1, job_name: 'Maple Street framing', budget: 40000, cost: 28926.2, running_cost: 1027.6, running_per_hour: 145,
                      people: ['Alex Rivera', 'Sam Okafor', 'Lena Novak', 'Tom Baker', 'Ivo Marin', 'Nora Lind'].map((n, i) => ({ user_id: i, full_name: n, first_name: n.split(' ')[0], on_break: i === 5, clock_in_time: null })) },
                    { job_id: 2, job_name: 'Lakeshore townhouses, block C', budget: 12000, cost: 11350, running_cost: 240, running_per_hour: 76,
                      people: ['Marta Diaz', 'Jon Pike'].map((n, i) => ({ user_id: 10 + i, full_name: n, first_name: n.split(' ')[0], on_break: false, clock_in_time: null })) },
                    { job_id: 3, job_name: 'Shop', budget: 0, cost: 4210.5, running_cost: 96, running_per_hour: 34,
                      people: [{ user_id: 20, full_name: 'Val Petrenko', first_name: 'Val', on_break: false, clock_in_time: null }] },
                ] }} />
                <div style={{ height: 14 }} />

                {/* ── Maps ── */}
                <div className="groups"><PlanCardView saving={false} onGotIt={() => {}} b={{ mode: 'shadow', status: 'early_access', plan: 'free', isAdmin: true, acknowledgedAt: null, organizations: 2, rule: { freePeople: 5, pricePerExtraPerson: 5, currency: 'CAD', noticeDays: 60 }, thisMonth: { month: '2026-11', peopleWorked: 10, accountPeople: 12, billablePeople: 7, amount: 35 }, lastMonth: { month: '2026-10', peopleWorked: 4, accountPeople: 4, billablePeople: 0, amount: 0 } }} /></div>
                <div className="card" style={{ marginBottom: 14 }}>
                    <h2>Address search and map</h2>
                    <AddressSearch onPick={a => { setFound(a); setPin({ lat: a.lat, lon: a.lon }); }} />
                    <p className="muted small" id="found">{found ? `${found.label} · ${found.postalCode} · ${found.lat.toFixed(5)}, ${found.lon.toFixed(5)}` : 'Nothing picked yet.'}</p>
                    <MapView height={260} onPick={(lat, lon) => setPin({ lat, lon })}
                        points={[{ lat: pin.lat, lon: pin.lon, kind: 'job', label: 'Job site' }, { lat: pin.lat + 0.0006, lon: pin.lon - 0.0009, kind: 'in', label: 'Clock in' }, { lat: pin.lat + 0.0002, lon: pin.lon + 0.0004, kind: 'ping' }, { lat: pin.lat - 0.0011, lon: pin.lon + 0.0019, kind: 'outside' }, { lat: pin.lat - 0.0003, lon: pin.lon + 0.0008, kind: 'out', label: 'Clock out' }]}
                        path={[[pin.lat + 0.0006, pin.lon - 0.0009], [pin.lat + 0.0002, pin.lon + 0.0004], [pin.lat - 0.0011, pin.lon + 0.0019], [pin.lat - 0.0003, pin.lon + 0.0008]]}
                        circle={{ lat: pin.lat, lon: pin.lon, radius: 100 }} />
                </div>

                {/* ── Home ── */}
                <section className="hero live">
                    <div>
                        <div className="hero-eyebrow">Monday, November 9</div>
                        <div className="hero-figure"><span className="dot live" /><span className="hero-num">2</span><span className="hero-unit">on the clock</span></div>
                        <div className="muted">of 14 active team members · 3 contractors</div>
                    </div>
                    <div className="head-actions"><a className="btn" href="#">Hours</a><a className="btn btn-primary" href="#">Team</a></div>
                </section>
                <div className="cards">
                    <a className="card stat-link" href="#"><div className="stat-label">Owed to crew</div><div className="stat danger">$18,420.50</div><div className="faint small">6 people · all periods</div></a>
                    <a className="card stat-link" href="#"><div className="stat-label">Clients owe you</div><div className="stat">$42,197.06</div><div className="small danger">4 sent invoices · 1 overdue</div></a>
                    <a className="card stat-link" href="#"><div className="stat-label">Near or in overtime</div><div className="stat caution">2</div><div className="faint small">0 over 44 h this week</div></a>
                </div>

                <div className="toolbar">
                    <input className="search" placeholder="Search by name or email" />
                    <label className="field inline"><span>Period</span><select><option>Oct 19 – Nov 1</option><option>Nov 2 – Nov 15</option></select></label>
                    <label className="check"><input type="checkbox" defaultChecked /> Show terminated</label>
                    <span className="spacer" />
                    <button className="btn" onClick={() => toast('Added 5 shifts to Alex Rivera')}>Toast</button>
                    <button className="btn" onClick={() => toast('This shift overlaps an existing shift on the same job.', 'error')}>Error toast</button>
                    <button className="btn" onClick={() => setLoading(v => !v)}>{loading ? 'Show content' : 'Show skeletons'}</button>
                    <button className="btn btn-primary" onClick={() => setDialog(true)}>Add member</button>
                </div>

                {loading ? <><SkeletonCards /><SkeletonTable rows={4} cols={6} /><div style={{ height: 16 }} /><SkeletonList n={2} /><div style={{ height: 16 }} /><SkeletonRecord groups={1} rows={3} /></> : (
                    <>
                        {/* ── Team ── */}
                        <div className="card card-flush">
                            <table className="table table-hover">
                                <thead><tr><th>Name</th><th>Type</th><th>Rate</th><th>This week</th><th>Balance</th><th>Status</th><th></th></tr></thead>
                                <tbody>
                                    {CREW.map(u => {
                                        const over = u.week >= u.cap, near = !over && u.week >= u.cap * 0.9;
                                        return (
                                            <tr key={u.name} className="row-click" {...rowOpens(() => toast(`Row opened: ${u.name}`))}>
                                                <td><a className="row-link" href="#"><span className={'dot' + (u.live ? ' live' : '')} /><strong>{u.name}</strong>{u.name === 'Alex Rivera' && <span className="pill">Admin</span>}</a>
                                                    <div className="faint small">{u.live ? `On the clock · ${u.job} since 7:02 AM` : 'name@example.com'}</div></td>
                                                <td>{u.type}</td>
                                                <td>{u.rate}</td>
                                                <td><div className={'week' + (over ? ' over' : near ? ' near' : '')}><span>{u.week.toFixed(1)} / {u.cap} h</span><div className="bar"><div style={{ width: `${Math.min(100, (u.week / u.cap) * 100)}%` }} /></div></div></td>
                                                <td>{u.bal === 'settled' ? <span className="faint">settled</span> : <span className={u.owe ? 'danger' : 'caution'}>{u.bal}</span>}</td>
                                                <td><span className={'pill' + (u.name === 'Liam Chen' ? ' caution' : u.name === 'Priya Nair' ? ' danger' : '')}>{u.name === 'Liam Chen' ? 'Inactive' : u.name === 'Priya Nair' ? 'Terminated' : 'Active'}</span></td>
                                                <td className="actions"><button className="btn btn-sm">{u.live ? 'End shift' : 'Clock in'}</button><RowMenu items={[{ label: 'View or edit details', onClick: () => toast('View') }, { label: 'Grant admin access', onClick: () => toast('Admin') }, { label: 'Terminate', onClick: () => toast('Terminate') }, { label: 'Delete employee', danger: true, onClick: () => toast('Delete', 'error') }]} /></td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* ── Payroll ── */}
                        <div className="periods" style={{ marginTop: 18 }}>
                            {PERIODS.map((p, i) => {
                                const out = p.net - p.paid;
                                return (
                                    <div key={p.label} className={'card card-flush period' + (i === 1 ? ' open' : '')}>
                                        <button className="period-head">
                                            <div><strong>{p.label}</strong><div className="faint small">4 people · 312.50 h</div></div>
                                            <div className="period-right">
                                                <div className="period-sums"><span><em>Gross</em>{usd(p.gross)}</span><span><em>Net</em>{usd(p.net)}</span><span><em>Paid</em>{usd(p.paid)}</span></div>
                                                <div className="settle">
                                                    {Math.abs(out) <= 0.009 ? <span className="pill live">Settled</span> : <span className="pill danger">Owed {usd(out)}</span>}
                                                    <div className="bar"><div className={Math.abs(out) <= 0.009 ? 'done' : ''} style={{ width: `${Math.min(100, (p.paid / p.net) * 100)}%` }} /></div>
                                                </div>
                                                <span className="period-chev" aria-hidden="true">›</span>
                                            </div>
                                        </button>
                                        {i === 1 && <div className="pad-left" style={{ paddingTop: 10 }}><span className="muted">Rows open here.</span> <button className="pill-btn">Ontario says 44 h — tap to apply</button></div>}
                                    </div>
                                );
                            })}
                        </div>

                        {/* ── Person ── */}
                        <div className="person-head" style={{ marginTop: 24 }}>
                            <div className="person-id">
                                <div className="avatar avatar-lg live">{initialsOf('Alex Rivera')}</div>
                                <div><h2>Alex Rivera<span className="pill">Admin</span></h2><div className="muted">Full-time · Active · On the clock at Maple Ridge – Lot 12</div></div>
                            </div>
                            <div className="head-actions"><button className="btn">End shift</button></div>
                        </div>
                        <div className="cards person-stats">
                            <div className="card"><div className="stat-label">This week</div><div className="stat stat-sm">41.2 h</div><div className="week near"><div className="bar"><div style={{ width: '93%' }} /></div><span>Close to overtime</span></div></div>
                            <div className="card"><div className="stat-label">Rate</div><div className="stat stat-sm">$32.00/h</div><div className="faint small">Full-time</div></div>
                            <button type="button" className="card stat-link"><div className="stat-label">Balance</div><div className="stat stat-sm danger">$1,240.00</div><div className="faint small">You owe them</div></button>
                        </div>
                        <div className="groups">
                            <div className="card card-flush">
                                <div className="eyebrow">Employment</div>
                                <div className="rrow clickable"><span className="rlabel">Employment type</span><span className="rvalue">Full-time</span><span className="rchev">›</span></div>
                                <div className="rrow clickable"><span className="rlabel">Current rate</span><span className="rvalue">$32.00/h</span><span className="rchev">›</span></div>
                                <div className="rrow"><span className="rlabel">Email</span><span className="rvalue">alex@example.com</span><span className="rlock">🔒</span></div>
                            </div>
                            <div className="card card-flush"><div className="eyebrow">On the clock</div><div className="empty">Nobody is clocked in right now.</div></div>
                        </div>
                    </>
                )}

                {dialog && (
                    <Dialog title="Add a team member" subtitle="They appear on the roster right away; the invite lets them sign in to the app." wide onClose={() => setDialog(false)}
                        footer={<SaveFooter onCancel={() => setDialog(false)} onSave={() => { setDialog(false); toast('Saved'); }} label="Add" />}>
                        <div className="grid-2">
                            <label className="field"><span>Full name</span><input defaultValue="Jordan Lee" /></label>
                            <label className="field"><span>Email</span><input type="email" placeholder="name@example.com" /></label>
                            <label className="field"><span>Employment type</span><select><option>Full-time</option><option>Contractor</option></select></label>
                            <label className="field"><span>Start date</span><input type="date" defaultValue="2026-11-09" /></label>
                        </div>
                        <div className="eyebrow nopad">Starting balance (optional)</div>
                        <p className="muted small">If this person was already on your payroll, enter what stands between you today.</p>
                        <label className="check"><input type="checkbox" defaultChecked /> Send an invite email now</label>
                        <p className="error-line">This is how an error line reads.</p>
                    </Dialog>
                )}
            </main>
        </div>
    );
}
