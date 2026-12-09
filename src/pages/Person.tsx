// The person record: the phone's Team record, in three groups — Identity,
// Employment, Account — with the same rules. Identity is locked once the
// person has claimed their account (they edit it themselves); employment
// facts are the employer's; your own row cannot be terminated here.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { team, type RosterUser, money, dateOnly, dateTime, employmentLabel, statusLabel, num, PROVINCES, joinShort, joinLong, dayNames } from '../api/team';
import { useAuth } from '../auth';
import { SkeletonRecord } from '../components/Skeleton';
import Dialog, { SaveFooter } from '../components/Dialog';
import { useRoster, ClockInDialog } from './Team';
import BalanceDialog from '../components/BalanceDialog';
import MemberActionDialog, { type MemberAction } from '../components/MemberActionDialog';
import { useToast } from '../components/Toast';
import { initialsOf } from '../layout/Shell';
import { tx, hoursText, perHour } from '../i18n';

type Editor =
    | { kind: 'text'; field: string; label: string; value: string; type?: string }
    | { kind: 'status' } | { kind: 'type' } | { kind: 'rate' } | { kind: 'tax' } | { kind: 'jurisdiction' } | { kind: 'clockin' } | { kind: 'end' } | { kind: 'balance' } | { kind: 'member'; action: MemberAction }
    | { kind: 'link'; email: string };          // the typed email already has an account → invitation for this record

function Row({ label, value, placeholder, onClick, locked, tone }: { label: string; value?: ReactNode; placeholder?: string; onClick?: () => void; locked?: boolean; tone?: 'caution' | 'danger' }) {
    const empty = value === undefined || value === null || value === '';
    return (
        <div className={'rrow' + (onClick && !locked ? ' clickable' : '')} onClick={locked ? undefined : onClick}>
            <div className="rlabel">{label}</div>
            <div className={'rvalue' + (empty ? ' faint' : '') + (tone ? ` ${tone}` : '')}>{empty ? (placeholder ?? tx("Not set")) : value}</div>
            {locked ? <span className="rlock" title={tx("Edited by the person in the app")}>🔒</span> : onClick ? <span className="rchev">›</span> : null}
        </div>
    );
}

export default function Person() {
    const { id } = useParams();
    const { session, org } = useAuth();
    const { data, error, reload } = useRoster();
    const [editor, setEditor] = useState<Editor | null>(null);
    const toast = useToast();
    const navigate = useNavigate();
    const [owedRow, setOwedRow] = useState<{ owed: number } | null>(null);
    const [owedTick, setOwedTick] = useState(0);
    useEffect(() => {
        if (!session || !org) return;
        team.owed(session.userId, org.organization_id).then(r => setOwedRow(r.employees.find(e => e.user_id === Number(id)) ?? null)).catch(() => {});
    }, [session, org, id, owedTick]);

    const user = useMemo(() => data?.users.find(u => u.id === Number(id)) ?? null, [data, id]);
    const self = !!user && user.id === session?.userId;
    const sealed = !!user && user.has_password;           // claimed account: identity is theirs
    const contractor = user?.employment_type === 'contractor';

    const save = useCallback(async (field: string, value: string) => {
        if (!session || !org || !user) return;
        try { await team.updateField(session.userId, org.organization_id, user.id, field, value); setEditor(null); await reload(); }
        catch (e) {
            // The person signed up on their own before being connected: the way
            // forward is an invitation for THIS record, not an error message.
            if (field === 'email' && e instanceof ApiError && e.code === 'EMAIL_HAS_ACCOUNT') { setEditor({ kind: 'link', email: value }); return; }
            toast(e instanceof ApiError ? e.message : tx("Could not save"), 'error');
        }
    }, [session, org, user, reload]);


    // The two schedule switches (their own endpoint; the server stamps "since"
    // and plans the coming weeks when the repeat goes on).
    const setSchedule = async (s: { hoursFromSchedule?: boolean; scheduleRepeats?: boolean }) => {
        if (!session || !org || !user) return;
        try {
            const r = await team.scheduleSettings(session.userId, org.organization_id, user.id, s);
            if (s.scheduleRepeats) toast(tx("Usual week saved: {0}. {1} coming shifts planned.", dayNames(r.usualWeek?.days), r.shiftsAdded));
            else if (s.hoursFromSchedule) toast(tx("From now on their finished planned shifts are recorded as hours."));
            else toast(tx("Saved"));
            reload();
        } catch (e) { toast(e instanceof ApiError ? e.message : tx("Could not save"), 'error'); }
    };

    const [scheduleHelp, setScheduleHelp] = useState(false);

    if (error) return <div className="card danger">{error}</div>;
    if (!data) return <SkeletonRecord groups={3} rows={4} />;
    if (!user) return <div className="card">{tx("This person is not on the team.")} <Link to="/team">{tx("Back to Team")}</Link></div>;

    const text = (field: string, label: string, value: string | null | undefined, type?: string): Editor => ({ kind: 'text', field, label, value: value ?? '', type });
    const address = [user.street, user.unit_number, user.city, user.state, user.postal_code, user.country].filter(Boolean).join(', ');
    const taxSummary = (() => {
        const parts: string[] = [];
        const basic = tx('Basic claim');
        parts.push(user.td1_federal == null && user.td1_provincial == null ? basic
            : `TD1 ${user.td1_federal != null ? money(user.td1_federal) : basic.toLowerCase()} / ${user.td1_provincial != null ? money(user.td1_provincial) : basic.toLowerCase()}`);
        if (user.cpp_exempt) parts.push(tx('CPP exempt'));
        if (user.ei_exempt) parts.push(tx('EI exempt'));
        if (num(user.pretax_deductions) > 0) parts.push(tx('Pre-tax {0}/pay', money(user.pretax_deductions)));
        if (user.tax_dependants > 0) parts.push(tx('Dependants: {0}', user.tax_dependants));
        if (num(user.opening_gross) > 0) parts.push(tx('{0} opening balances', user.opening_year));
        return parts.join('  ·  ');
    })();

    return (
        <>
            <p><Link to="/team">{tx("‹ Team")}</Link></p>
            <div className="person-head">
                <div className="person-id">
                    <div className={'avatar avatar-lg' + (user.is_clocked_in ? ' live' : '')} aria-hidden="true">{initialsOf(user.full_name || user.email)}</div>
                    <div>
                    <h2>{user.full_name}{self && <span className="pill">{tx("You")}</span>}{user.role === 'employer' ? <span className="pill">{tx("Owner")}</span> : user.is_admin ? <span className="pill">{tx("Admin")}</span> : null}{!user.joined && <span className="pill caution" title={joinLong(user)}>{joinShort(user)}</span>}</h2>
                    <div className="muted">{employmentLabel(user.employment_type)} · {statusLabel(user.status)}{user.is_clocked_in ? tx(" · On the clock{0}", user.current_job_name ? tx(' at {0}', user.current_job_name) : '') : ''}</div>
                    </div>
                </div>
                <div className="head-actions">
                    {user.status === 'active' && (user.is_clocked_in
                        ? <button className="btn" onClick={() => setEditor({ kind: 'end' })}>{tx("End shift")}</button>
                        : <button className="btn" onClick={() => setEditor({ kind: 'clockin' })}>{tx("Clock in")}</button>)}
                    {!user.joined && session && org && (
                        <button className="btn" onClick={async () => {
                            if (!user.email) { toast(tx("Add their email first, then send the invitation.")); setEditor(text('email', tx('Email'), '', 'email')); return; }
                            try { const r = await team.sendInvite(session.email, user.email, org.organization_id); toast(r.message ?? tx("Invite sent")); }
                            catch (e) { toast(e instanceof ApiError ? e.message : tx("Could not send the invite"), 'error'); }
                        }}>{tx("Send invite")}</button>
                    )}
                </div>
            </div>
            {/* The three figures an employer looks for first; Balance opens its sheet. */}
            <div className="cards person-stats">
                <div className="card">
                    <div className="stat-label">{tx("This week")}</div>
                    <div className="stat stat-sm">{hoursText(user.week_hours)}</div>
                    {data.overtime?.enabled && data.overtime.threshold > 0 && (() => {
                        const cap = data.overtime.threshold, over = user.week_hours >= cap, near = !over && user.week_hours >= cap * 0.9;
                        return <div className={'week' + (over ? ' over' : near ? ' near' : '')}><div className="bar"><div style={{ width: `${Math.min(100, (user.week_hours / cap) * 100)}%` }} /></div><span>{over ? tx("In overtime") : near ? tx("Close to overtime") : tx("of {0} h", cap)}</span></div>;
                    })()}
                </div>
                <div className="card">
                    <div className="stat-label">{tx("Rate")}</div>
                    <div className="stat stat-sm">{user.current_rate != null ? perHour(money(user.current_rate)) : '—'}</div>
                    <div className="faint small">{employmentLabel(user.employment_type)}{num(user.salary_amount) > 0 ? tx(" · {0} a year", money(user.salary_amount)) : ''}</div>
                </div>
                {user.role !== 'employer' && (
                    <button type="button" className="card stat-link" onClick={() => setEditor({ kind: 'balance' })}>
                        <div className="stat-label">{tx("Balance")}</div>
                        <div className={'stat stat-sm' + (owedRow && owedRow.owed > 0.005 ? ' danger' : owedRow && owedRow.owed < -0.005 ? ' caution' : '')}>{owedRow ? money(Math.abs(owedRow.owed)) : '—'}</div>
                        <div className="faint small">{!owedRow ? ' ' : Math.abs(owedRow.owed) < 0.005 ? tx("Settled") : owedRow.owed > 0 ? tx("You owe them") : tx("They owe you")}</div>
                    </button>
                )}
            </div>

            <div className="groups">
                <section className="card card-flush">
                    <div className="eyebrow">{tx("Identity")}</div>
                    {sealed && <p className="muted small pad">{self ? tx("Your name, email and phone are edited in the app under Settings → Edit Profile.") : tx("This person has activated their account and manages their own name, email, phone and address in the app.")}</p>}
                    <Row label={tx("Full name")} value={user.full_name} locked={sealed} onClick={() => setEditor(text('full_name', tx('Full name'), user.full_name))} />
                    <Row label={tx("Email")} value={user.email} placeholder={tx("No email yet")} locked={sealed} onClick={() => setEditor(text('email', tx('Email'), user.email, 'email'))} />
                    <Row label={tx("Phone")} value={user.phone_number} locked={sealed} onClick={() => setEditor(text('phone_number', tx('Phone'), user.phone_number))} />
                    <Row label={tx("Address")} value={address} locked={sealed} onClick={() => setEditor(text('street', tx('Street'), user.street))} />
                    <Row label={tx("Date of birth")} value={dateOnly(user.dob)} locked={sealed} onClick={() => setEditor(text('dob', tx('Date of birth'), user.dob?.slice(0, 10), 'date'))} />
                    {!contractor && <Row label={tx("SIN")} value={user.taxpayer_id ? '•••••' + user.taxpayer_id.slice(-3) : null} locked={sealed}
                        onClick={() => setEditor(text('taxpayer_id', tx('SIN (9 digits)'), ''))} />}
                </section>

                <section className="card card-flush">
                    <div className="eyebrow">{tx("Employment")}</div>
                    <Row label={tx("Start date")} value={dateOnly(user.start_date ?? user.joined_at)} onClick={() => setEditor(text('start_date', tx('Start date'), (user.start_date ?? '').slice(0, 10), 'date'))} />
                    <Row label={tx("Employment type")} value={employmentLabel(user.employment_type)} onClick={() => setEditor({ kind: 'type' })} />
                    {contractor && <Row label={tx("GST/HST registration #")} value={user.tax_registration_number} placeholder={tx("Not on file — no GST/HST is added to their pay")} tone={user.tax_registration_number ? undefined : 'caution'}
                        onClick={() => setEditor(text('tax_registration_number', tx('GST/HST registration number'), user.tax_registration_number))} />}
                    <Row label={tx("Status")} value={statusLabel(user.status)} tone={user.status === 'terminated' ? 'danger' : user.status === 'inactive' ? 'caution' : undefined}
                        locked={self} onClick={() => setEditor({ kind: 'status' })} />
                    <Row label={tx("Pay rate")} value={user.current_rate != null ? `${money(user.current_rate)}/h${num(user.salary_amount) > 0 ? `  ·  ${money(user.salary_amount)}/yr` : ''}` : null}
                        placeholder={tx("Tap to set")} onClick={() => setEditor({ kind: 'rate' })} />
                    {!contractor && <Row label={tx("Tax profile")} value={taxSummary} onClick={() => setEditor({ kind: 'tax' })} />}
                    {!contractor && <Row label={tx("Tax jurisdiction")} value={user.tax_jurisdiction_override?.replace(/^CA-/, '')} placeholder={tx("Organization’s province")} onClick={() => setEditor({ kind: 'jurisdiction' })} />}
                    {user.role !== 'employer' && <Row label={tx("Balance")} value={owedRow ? (Math.abs(owedRow.owed) < 0.005 ? tx("Settled") : owedRow.owed > 0 ? tx("You owe them {0}", money(owedRow.owed)) : tx("They owe you {0}", money(-owedRow.owed))) : undefined}
                        placeholder={tx("Loading…")} tone={owedRow && owedRow.owed > 0.005 ? 'danger' : undefined} onClick={() => setEditor({ kind: 'balance' })} />}
                    <Row label={tx("Notes")} value={user.notes} placeholder={tx("Optional — tap to add")} onClick={() => setEditor(text('notes', tx('Notes'), user.notes))} />
                    <Row label={tx("Geofencing")} value={user.geofence_enabled ? tx("Enabled ({0} m)", user.geofence_radius ?? 100) : tx("Disabled")} />
                </section>

                <section className="card card-flush">
                    <div className="eyebrow">{tx("Schedule")} <button type="button" className="btn btn-sm help-q" title={tx("How it works")} aria-label={tx("How it works")} onClick={() => setScheduleHelp(true)}>?</button></div>
                    <p className="muted small pad">{tx("For someone who does not clock in: plan their week in Schedule, publish it, and let it run.")}</p>
                    <Row label={tx("Hours follow the schedule")} value={user.hours_from_schedule ? tx("On") : tx("Off")}
                        onClick={() => setSchedule({ hoursFromSchedule: !user.hours_from_schedule })} />
                    <Row label={tx("Repeat the schedule every week")} value={user.schedule_repeats ? (user.schedule_repeat_days?.length ? tx("On · {0}", dayNames(user.schedule_repeat_days)) : tx("On")) : tx("Off")}
                        onClick={() => setSchedule({ scheduleRepeats: !user.schedule_repeats })} />
                </section>

                <section className="card card-flush">
                    <div className="eyebrow">{tx("Account")}</div>
                    <Row label={tx("Admin access")} value={user.is_admin ? tx("Yes") : tx("No")} locked={self || user.role === 'employer'}
                        onClick={() => save('is_admin', user.is_admin ? 'false' : 'true')} />
                    <Row label={tx("Registered")} value={dateTime(user.created_at)} />
                    <Row label={tx("Joined organization")} value={user.joined ? dateTime(user.joined_at) : joinLong(user)} tone={user.joined ? undefined : 'caution'} />
                    {!user.joined && user.verification_code && <Row label={tx("Invite code")} value={user.verification_code} />}
                    <Row label={tx("Last active")} value={dateTime(user.org_last_login)} placeholder={tx("Never")} />
                </section>
            </div>

            {/* The exits, apart from everything else — as on the phone's record. Never for yourself or the owner. */}
            {!self && user.role !== 'employer' && (
                <div className="danger-zone">
                    {user.status === 'terminated' || user.status === 'inactive'
                        ? <button className="btn" onClick={() => setEditor({ kind: 'member', action: 'reactivate' })}>{tx("Reactivate")}</button>
                        : <button className="btn" onClick={() => setEditor({ kind: 'member', action: 'terminate' })}>{tx("Terminate")}</button>}
                    <button className="btn btn-danger" onClick={() => setEditor({ kind: 'member', action: 'delete' })}>{tx("Delete employee")}</button>
                </div>
            )}

            {editor?.kind === 'member' && <MemberActionDialog user={user} action={editor.action} onClose={() => setEditor(null)}
                onDone={msg => { const gone = editor.action === 'delete'; setEditor(null); toast(msg); if (gone) navigate('/team'); else reload(); }} />}
            {editor?.kind === 'text' && <TextDialog ed={editor} onClose={() => setEditor(null)} onSave={save} />}
            {editor?.kind === 'link' && session && org && (
                <LinkAccountDialog name={user.full_name} email={editor.email} onClose={() => setEditor(null)}
                    onSend={async () => {
                        await team.sendInvite(session.email, editor.email, org.organization_id, user.id);
                        setEditor(null);
                        toast(tx('Invitation sent to {0}. This record becomes theirs when they accept.', editor.email));
                    }} />
            )}
            {editor?.kind === 'status' && (
                <ChoiceDialog title={tx("Status")} options={[['active', tx("Active")], ['inactive', tx("Inactive")], ['terminated', tx("Terminated")]]} current={user.status} onClose={() => setEditor(null)} onPick={v => save('status', v)} />
            )}
            {editor?.kind === 'type' && (
                <ChoiceDialog title={tx("Employment type")} options={[['full_time', tx("Full-time")], ['part_time', tx("Part-time")], ['casual', tx("Casual")], ['contractor', tx("Independent Contractor")], ['salary', tx("Salaried")]]} current={user.employment_type ?? ''} onClose={() => setEditor(null)} onPick={v => save('employment_type', v)} />
            )}
            {editor?.kind === 'jurisdiction' && (
                <ChoiceDialog title={tx("Tax jurisdiction")} subtitle={tx("Taxes follow the province where this person reports to work — the organization’s, unless they work from an establishment in another one. Changes apply to pay periods calculated from now on.")}
                    options={[['', tx("Organization’s province")], ...PROVINCES.map(p => [`CA-${p}`, p] as [string, string])]}
                    current={user.tax_jurisdiction_override ?? ''} onClose={() => setEditor(null)} onPick={v => save('tax_jurisdiction_override', v)} />
            )}
            {editor?.kind === 'rate' && <RateDialog user={user} onClose={() => setEditor(null)} onSave={async (rate, salary) => { await save('current_rate', rate); if (salary !== undefined) await save('salary_amount', salary); }} />}
            {editor?.kind === 'balance' && <BalanceDialog userId={user.id} name={user.full_name} onClose={() => setEditor(null)} onChanged={() => setOwedTick(t => t + 1)} />}
            {scheduleHelp && <ScheduleHelp onClose={() => setScheduleHelp(false)} />}
            {editor?.kind === 'tax' && <TaxProfileDialog user={user} onClose={() => setEditor(null)} onDone={() => { setEditor(null); reload(); }} onError={m => toast(m, 'error')} />}
            {editor?.kind === 'clockin' && <ClockInDialog user={user} onClose={() => setEditor(null)} onDone={() => { setEditor(null); reload(); }} />}
            {editor?.kind === 'end' && session && org && (
                <Dialog title={tx("End {0}'s shift?", user.full_name)} onClose={() => setEditor(null)}
                    footer={<SaveFooter onCancel={() => setEditor(null)} label={tx("End shift")} onSave={async () => {
                        try { await team.endShift(session.userId, user.current_clock_in_id!, new Date().toISOString(), org.organization_id); setEditor(null); reload(); }
                        catch (e) { toast(e instanceof ApiError ? e.message : tx("Could not end the shift"), 'error'); }
                    }} />}>
                    <p className="muted">{tx("The shift ends now; times can be adjusted on their hours afterwards.")}</p>
                </Dialog>
            )}
        </>
    );
}

function TextDialog({ ed, onClose, onSave }: { ed: Extract<Editor, { kind: 'text' }>; onClose: () => void; onSave: (field: string, value: string) => Promise<void> }) {
    const [v, setV] = useState(ed.value);
    const [saving, setSaving] = useState(false);
    return (
        <Dialog title={ed.label} onClose={onClose} footer={<SaveFooter onCancel={onClose} saving={saving} onSave={async () => { setSaving(true); await onSave(ed.field, v.trim()); setSaving(false); }} />}>
            <label className="field"><span>{ed.label}</span>
                {ed.field === 'notes'
                    ? <textarea rows={4} value={v} onChange={e => setV(e.target.value)} />
                    : <input type={ed.type ?? 'text'} value={v} onChange={e => setV(e.target.value)} autoFocus />}
            </label>
        </Dialog>
    );
}

// "This email already has an account": the worker signed up on their own. Sending the
// invitation FOR this record hands it to their account when they accept.
function LinkAccountDialog({ name, email, onClose, onSend }: { name: string; email: string; onClose: () => void; onSend: () => Promise<void> }) {
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    return (
        <Dialog title={tx("This email already has an account")} onClose={onClose}
            footer={<SaveFooter onCancel={onClose} saving={sending} label={tx("Send invitation")} onSave={async () => {
                setSending(true); setError(null);
                try { await onSend(); } catch (e) { setError(e instanceof ApiError ? e.message : tx("Could not send the invite")); setSending(false); }
            }} />}>
            <p>{tx("{0} is already signed up to ClockInOut — most likely {1} created an account before being connected to your team.", email, name || tx("this person"))}</p>
            <p className="muted">{tx("Send an invitation for this record. When they accept it in the app, their account takes the record over, with the hours and pay you have entered. Nothing is lost, and no second person appears on your team.")}</p>
            {error && <p className="error-line">{error}</p>}
        </Dialog>
    );
}

function ChoiceDialog({ title, subtitle, options, current, onClose, onPick }: { title: string; subtitle?: string; options: [string, string][]; current: string; onClose: () => void; onPick: (v: string) => void }) {
    return (
        <Dialog title={title} subtitle={subtitle} onClose={onClose}>
            <div className="choices">
                {options.map(([v, l]) => (
                    <button key={v} className={'choice' + (v === current ? ' selected' : '')} onClick={() => v === current ? onClose() : onPick(v)}>{l}{v === current && <span>✓</span>}</button>
                ))}
            </div>
        </Dialog>
    );
}

function RateDialog({ user, onClose, onSave }: { user: RosterUser; onClose: () => void; onSave: (rate: string, salary?: string) => Promise<void> }) {
    const [salaryMode, setSalaryMode] = useState(num(user.salary_amount) > 0);
    const [rate, setRate] = useState(user.current_rate != null ? String(user.current_rate) : '');
    const [salary, setSalary] = useState(num(user.salary_amount) > 0 ? String(Math.round(num(user.salary_amount))) : '');
    const derived = salary ? Math.round((Number(salary) / 2080) * 100) / 100 : null;
    const [saving, setSaving] = useState(false);
    return (
        <Dialog title={tx("Pay rate")} subtitle={tx("Hours, overtime and taxes run on the hourly rate; a salary is the number people discussed, shown on paystubs.")} onClose={onClose}
            footer={<SaveFooter onCancel={onClose} saving={saving} disabled={salaryMode ? derived == null : !rate} onSave={async () => {
                setSaving(true);
                if (salaryMode) await onSave(String(derived), salary); else await onSave(rate, '');
                setSaving(false);
            }} />}>
            <label className="check"><input type="checkbox" checked={salaryMode} onChange={e => setSalaryMode(e.target.checked)} /> {tx("Paid an annual salary")}</label>
            {salaryMode ? (
                <label className="field"><span>{tx("Annual salary ($/year)")}</span>
                    <input inputMode="decimal" value={salary} onChange={e => setSalary(e.target.value.replace(/[^0-9.]/g, ''))} />
                    <small className="muted">{derived != null ? `= ${money(derived)}/h (salary ÷ 2,080 h)` : tx("The hourly rate is salary ÷ 2,080 h.")}</small>
                </label>
            ) : (
                <label className="field"><span>{tx("Hourly rate ($/h)")}</span>
                    <input inputMode="decimal" value={rate} onChange={e => setRate(e.target.value.replace(/[^0-9.]/g, ''))} autoFocus />
                </label>
            )}
        </Dialog>
    );
}

function TaxProfileDialog({ user, onClose, onDone, onError }: { user: RosterUser; onClose: () => void; onDone: () => void; onError: (m: string) => void }) {
    const { org } = useAuth();
    const s = (v: unknown) => (v == null || num(v) === 0 ? '' : String(num(v)).replace(/\.00$/, ''));
    const [fed, setFed] = useState(user.td1_federal != null ? s(user.td1_federal) : '');
    const [prov, setProv] = useState(user.td1_provincial != null ? s(user.td1_provincial) : '');
    const [cpp, setCpp] = useState(user.cpp_exempt);
    const [ei, setEi] = useState(user.ei_exempt);
    const [pretax, setPretax] = useState(s(user.pretax_deductions));
    const [deps, setDeps] = useState(user.tax_dependants > 0 ? String(user.tax_dependants) : '');
    const year = new Date().getFullYear();
    const opening0 = [user.opening_gross, user.opening_cpp, user.opening_cpp2, user.opening_ei, user.opening_federal_tax, user.opening_provincial_tax].map(s);
    const [opening, setOpening] = useState(opening0);
    const [saving, setSaving] = useState(false);
    const dec = (v: string) => v.replace(/[^0-9.]/g, '');

    async function save() {
        if (!org) return;
        setSaving(true);
        try {
            await team.setTaxProfile(user.id, org.organization_id, {
                td1Federal: fed ? Number(fed) : null, td1Provincial: prov ? Number(prov) : null,
                cppExempt: cpp, eiExempt: ei, pretaxDeductions: Number(pretax) || 0, dependants: Number(deps) || 0,
            });
            if (opening.join('|') !== opening0.join('|')) {
                const v = opening.map(x => Number(x) || 0);
                await team.setOpeningBalances(user.id, org.organization_id, year, { gross: v[0], cpp: v[1], cpp2: v[2], ei: v[3], federalTax: v[4], provincialTax: v[5] });
            }
            onDone();
        } catch (e) { onError(e instanceof ApiError ? e.message : tx('Could not save the tax profile')); setSaving(false); }
    }
    const openingLabels = [tx('Gross pay so far ($)'), tx('CPP deducted ($)'), tx('CPP2 deducted ($)'), tx('EI deducted ($)'), tx('Federal tax deducted ($)'), tx('Provincial tax deducted ($)')];

    return (
        <Dialog title={tx("Tax profile")} wide onClose={onClose}
            subtitle={tx("From the TD1 forms on file. Leave a claim amount blank to use the basic personal amount. Changes apply to pay periods calculated from now on; calculated periods keep their figures until you edit them.")}
            footer={<SaveFooter onCancel={onClose} onSave={save} saving={saving} />}>
            <div className="grid-2">
                <label className="field"><span>{tx("Federal TD1 total claim ($)")}</span><input inputMode="decimal" value={fed} onChange={e => setFed(dec(e.target.value))} placeholder={tx("Basic personal amount")} />
                    <small className="muted">{tx("The “Total claim amount” line at the bottom of the federal TD1. Blank = the basic personal amount — most people claim only that.")}</small></label>
                <label className="field"><span>{tx("Provincial TD1 total claim ($)")}</span><input inputMode="decimal" value={prov} onChange={e => setProv(dec(e.target.value))} placeholder={tx("Basic personal amount")} />
                    <small className="muted">{tx("Same line on the provincial TD1 (TD1ON for Ontario).")}</small></label>
            </div>
            <label className="check"><input type="checkbox" checked={cpp} onChange={e => setCpp(e.target.checked)} /> {tx("CPP exempt")} <span className="muted">{tx("— under 18, over 70, or a CPT30 election on file")}</span></label>
            <label className="check"><input type="checkbox" checked={ei} onChange={e => setEi(e.target.checked)} /> {tx("EI exempt")} <span className="muted">{tx("— not at arm’s length with the employer, e.g. close family")}</span></label>
            <div className="grid-2">
                <label className="field"><span>{tx("Pre-tax deductions per pay ($)")}</span><input inputMode="decimal" value={pretax} onChange={e => setPretax(dec(e.target.value))} placeholder="0" />
                    <small className="muted">{tx("RRSP contributions or union dues deducted at source.")}</small></label>
                <label className="field"><span>{tx("Dependants")}</span><input inputMode="numeric" value={deps} onChange={e => setDeps(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="0" />
                    <small className="muted">{tx("Children under 18 and infirm dependants. Ontario tax reduction only.")}</small></label>
            </div>
            <h3 style={{ marginTop: 8 }}>{tx("Earlier in")} {year}{tx(", before ClockInOut")}</h3>
            <p className="muted small">{tx("What this organization already paid and deducted for this person this year, from your old payroll. Needed so CPP and EI stop at their yearly maximums and paystubs show true year-to-date figures. Only this organization’s own figures — the maximums are per employer, so another employer’s deductions never go here.")}</p>
            <div className="grid-2">
                {openingLabels.map((l, i) => (
                    <label key={l} className="field"><span>{l}</span><input inputMode="decimal" value={opening[i]} placeholder="0" onChange={e => setOpening(o => o.map((x, j) => j === i ? dec(e.target.value) : x))} /></label>
                ))}
            </div>
        </Dialog>
    );
}

// The "?" beside the two schedule switches. Only what a person needs to
// predict what will happen — the full rules are the server's
// (services/scheduleHours.service.js).
function ScheduleHelp({ onClose }: { onClose: () => void }) {
    return (
        <Dialog title={tx("How the schedule switches work")} wide onClose={onClose}
            footer={<button className="btn btn-primary" type="button" onClick={onClose}>{tx("Close")}</button>}>
            <h3>{tx("Hours follow the schedule")}</h3>
            <ul className="help-list">
                <li>{tx("Each published shift is recorded as hours when it ends.")}</li>
                <li>{tx("It starts when you switch it on. Earlier days are not filled in.")}</li>
                <li>{tx("If the person clocked in that day, nothing is added.")}</li>
                <li>{tx("A day off: delete that day’s shift in Schedule before it ends.")}</li>
            </ul>
            <h3>{tx("Repeat the schedule every week")}</h3>
            <ul className="help-list">
                <li>{tx("Switching it on saves their usual week: the latest week you have published for them.")}</li>
                <li>{tx("A new week is planned from it every Monday, two weeks ahead.")}</li>
                <li>{tx("Anything you change in Schedule afterwards (a day deleted, a shift moved) changes that week only.")}</li>
                <li>{tx("To change the usual week: set next week up the way you want, then switch this off and on.")}</li>
                <li>{tx("Switching it off stops the planning. Shifts already planned stay.")}</li>
            </ul>
        </Dialog>
    );
}
