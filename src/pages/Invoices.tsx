// Invoices: the list with client, job, dates, total and status; PDF,
// Send / Resend, Mark paid / unpaid; New, edit a draft, Copy, delete.
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import { orgApi, type InvoiceRow } from '../api/org';
import { clientsApi, invoicesApi } from '../api/invoices';
import { money } from '../api/payroll';
import { dateOnly } from '../api/team';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { SkeletonLines, SkeletonTable } from '../components/Skeleton';
import Dialog, { SaveFooter } from '../components/Dialog';
import InvoiceEditor from './InvoiceEditor';
import RowMenu from '../components/Menu';
import { InvoiceStatsDialog } from '../components/StatsDialog';
import { useToast } from '../components/Toast';
import { tx } from '../i18n';
import { rowOpens } from '../components/rowClick';

export default function Invoices() {
    const { session, org } = useAuth();
    const [invoices, setInvoices] = useState<InvoiceRow[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [confirmSend, setConfirmSend] = useState<InvoiceRow | null>(null);
    const [editor, setEditor] = useState<{ invoiceId?: number; copyOf?: number; clientId?: number; readOnly?: boolean } | null>(null);
    // Every invoice opens from its row: a draft or a sent one to edit, a paid or cancelled one to look at.
    const open = (i: InvoiceRow) => setEditor({ invoiceId: i.id, readOnly: !(i.status === 'draft' || i.status === 'sent') });
    // The filters the phones have: what the row SAYS (an unpaid invoice past
    // its due date is "overdue", not "sent"), the client, the job, the year it
    // was issued, and a search box.
    const [filter, setFilter] = useState<'all' | 'draft' | 'sent' | 'overdue' | 'paid' | 'cancelled'>('all');
    const [client, setClient] = useState<number | ''>('');
    const [job, setJob] = useState<number | ''>('');
    const [year, setYear] = useState<number | ''>('');
    const [q, setQ] = useState('');
    const [showDeleted, setShowDeleted] = useState(false);
    const [paying, setPaying] = useState<InvoiceRow | null>(null);
    const [stats, setStats] = useState(false);
    // Clients → "New invoice" lands here with the client already chosen.
    const location = useLocation();
    const forClient = (location.state as { newForClient?: number } | null)?.newForClient;
    useEffect(() => { if (forClient) { setEditor({ clientId: forClient }); window.history.replaceState({}, ''); } }, [forClient]);

    const load = useCallback(() => {
        if (!session || !org) return;
        orgApi.invoices(session.userId, org.organization_id, undefined, showDeleted).then(r => { setInvoices(r.invoices); setError(null); })
            .catch(e => setError(e instanceof ApiError ? e.message : tx("Could not load invoices")));
    }, [session, org, showDeleted]);
    useEffect(() => { setInvoices(null); load(); }, [load]);

    const toast = useToast();
    const [confirmAct, setConfirmAct] = useState<{ inv: InvoiceRow; kind: 'cancel' | 'delete' } | null>(null);
    async function act(inv: InvoiceRow, kind: 'pdf' | 'send' | 'unpaid' | 'delete' | 'marksent' | 'cancel' | 'restore', recipients?: string[]) {
        if (!session || !org) return;
        setBusy(`${kind}-${inv.id}`); setError(null);
        try {
            if (kind === 'pdf') { const r = await orgApi.invoicePdf(session.userId, org.organization_id, inv.id); const u = r.pdf_url ?? r.pdfUrl; if (u) window.open(u, '_blank', 'noopener'); }
            else if (kind === 'send') { await orgApi.sendInvoice(session.userId, org.organization_id, inv.id, recipients); setConfirmSend(null); toast(tx("{0} sent", inv.invoice_number)); load(); }
            else if (kind === 'restore') { await invoicesApi.recover(session.userId, org.organization_id, inv.id); toast(`${inv.invoice_number} restored`); load(); }
            else if (kind === 'unpaid') { await orgApi.setInvoiceStatus(session.userId, org.organization_id, inv.id, 'sent'); load(); }
            // Handed over on paper or sent from your own mail: sent, with no email from here.
            else if (kind === 'marksent') { await orgApi.setInvoiceStatus(session.userId, org.organization_id, inv.id, 'sent'); toast(tx("{0} marked as sent", inv.invoice_number)); load(); }
            else if (kind === 'cancel') { await orgApi.setInvoiceStatus(session.userId, org.organization_id, inv.id, 'cancelled'); setConfirmAct(null); toast(`${inv.invoice_number} cancelled`); load(); }
            else { await invoicesApi.remove(session.userId, org.organization_id, inv.id); setConfirmAct(null); toast(`${inv.invoice_number} deleted`); load(); }
        } catch (e) { setError(e instanceof ApiError ? e.message : tx("Could not do that")); }
        finally { setBusy(null); }
    }

    if (error && !invoices) return <div className="card danger">{error}</div>;
    if (!invoices) return <SkeletonTable rows={6} cols={7} />;
    const shown = (i: InvoiceRow) => (i.is_overdue && i.status === 'sent' ? 'overdue' : i.status);
    const yearOf = (i: InvoiceRow) => Number((i.issue_date ?? '').slice(0, 4)) || null;
    // The choices come from the invoices themselves: only clients, jobs and years that have one.
    const byName = (a: [number, string], b: [number, string]) => a[1].localeCompare(b[1]);
    const clientChoices = [...new Map(invoices.filter(i => i.client_name).map(i => [i.client_id, i.client_name as string])).entries()].sort(byName);
    const jobChoices = [...new Map(invoices.filter(i => i.job_id != null && i.job_name).map(i => [i.job_id as number, i.job_name as string])).entries()].sort(byName);
    const yearChoices = [...new Set(invoices.map(yearOf).filter((y): y is number => y != null))].sort((a, b) => b - a);
    const needle = q.trim().toLowerCase();
    const list = invoices.filter(i =>
        (filter === 'all' || shown(i) === filter)
        && (client === '' || i.client_id === client)
        && (job === '' || i.job_id === job)
        && (year === '' || yearOf(i) === year)
        && (needle === '' || i.invoice_number.toLowerCase().includes(needle) || (i.client_name ?? '').toLowerCase().includes(needle)
            || (i.job_name ?? '').toLowerCase().includes(needle) || shown(i).includes(needle) || Number(i.total).toFixed(2).includes(needle)));
    const filtering = filter !== 'all' || client !== '' || job !== '' || year !== '' || needle !== '';
    const clearFilters = () => { setFilter('all'); setClient(''); setJob(''); setYear(''); setQ(''); };
    const outstanding = invoices.filter(i => i.status === 'sent' && !i.is_deleted).reduce((s, i) => s + Number(i.total), 0);

    return (
        <>
            <div className="toolbar">
                <input className="search" placeholder={tx("Search number, client, job or amount")} value={q} onChange={e => setQ(e.target.value)} />
                <div className="muted small">{tx("Outstanding")} {money(outstanding)}</div>
                <span className="spacer" />
                <button className="btn" onClick={() => setStats(true)}>{tx("Statistics")}</button>
                <button className="btn btn-primary" onClick={() => setEditor({})}>{tx("New invoice")}</button>
            </div>
            <div className="toolbar">
                <label className="field inline"><span>{tx("Show")}</span>
                    <select value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
                        <option value="all">{tx("All")}</option><option value="draft">{tx("Drafts")}</option><option value="sent">{tx("Sent")}</option>
                        <option value="overdue">{tx("Overdue")}</option><option value="paid">{tx("Paid")}</option><option value="cancelled">{tx("Cancelled")}</option>
                    </select></label>
                <label className="field inline"><span>{tx("Client")}</span>
                    <select value={client} onChange={e => setClient(e.target.value === '' ? '' : Number(e.target.value))}><option value="">{tx("All clients")}</option>{clientChoices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
                <label className="field inline"><span>{tx("Job")}</span>
                    <select value={job} onChange={e => setJob(e.target.value === '' ? '' : Number(e.target.value))}><option value="">{tx("All jobs")}</option>{jobChoices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
                <label className="field inline"><span>{tx("Year")}</span>
                    <select value={year} onChange={e => setYear(e.target.value === '' ? '' : Number(e.target.value))}><option value="">{tx("All years")}</option>{yearChoices.map(y => <option key={y} value={y}>{y}</option>)}</select></label>
                <label className="check"><input type="checkbox" checked={showDeleted} onChange={e => setShowDeleted(e.target.checked)} /> {tx("Show deleted")}</label>
                {filtering && <button className="btn btn-sm" onClick={clearFilters}>{tx("Clear filters")}</button>}
            </div>
            {error && <p className="error-line">{error}</p>}
            <div className="card card-flush">
                {list.length === 0 ? <div className="empty">{filtering ? tx("No invoices match these filters.") : tx("No invoices here.")}</div> : (
                    <table className="table table-hover">
                        <thead><tr><th>{tx("Number")}</th><th>{tx("Client")}</th><th>{tx("Job")}</th><th>{tx("Issued")}</th><th>{tx("Due")}</th><th>{tx("Total")}</th><th>{tx("Status")}</th><th></th></tr></thead>
                        <tbody>
                            {list.map(i => (
                                <tr key={i.id} className={i.is_deleted ? 'muted' : 'row-click'}
                                    {...(!i.is_deleted ? rowOpens(() => open(i)) : {})}>
                                    <td>{!i.is_deleted ? <button className="row-link linkish" title={i.status === 'draft' || i.status === 'sent' ? tx("Edit") : tx("View")} onClick={() => open(i)}><strong>{i.invoice_number}</strong></button> : <strong>{i.invoice_number}</strong>}{i.is_opening && <span className="pill" title={tx("A balance carried forward from before the app")}>{tx("Carried forward")}</span>}</td>
                                    <td>{i.client_name ?? '—'}</td>
                                    <td>{i.job_name ?? <span className="faint">—</span>}</td>
                                    <td>{i.status === 'draft' ? <span className="faint">{tx("on send")}</span> : dateOnly(i.issue_date)}</td>
                                    <td className={i.is_overdue ? 'danger' : ''}>{i.status === 'draft' ? <span className="faint">{tx("on send")}</span> : dateOnly(i.due_date)}</td>
                                    <td>{money(i.total)}</td>
                                    <td>{i.is_deleted ? <span className="pill danger">{tx("Deleted")}</span> : <span className={'pill' + (i.status === 'paid' ? ' live' : i.is_overdue ? ' danger' : i.status === 'draft' ? ' caution' : '')}>{i.is_overdue && i.status === 'sent' ? tx("Overdue") : tx(i.status.charAt(0).toUpperCase() + i.status.slice(1))}</span>}</td>
                                    {i.is_deleted ? <td className="actions"><button className="btn btn-sm" disabled={busy === `restore-${i.id}`} onClick={() => act(i, 'restore')}>{tx("Restore")}</button></td> : <td className="actions">
                                        <button className="btn btn-sm" disabled={busy === `pdf-${i.id}`} onClick={() => act(i, 'pdf')}>{tx("PDF")}</button>
                                        {(i.status === 'draft' || i.status === 'sent') && <button className="btn btn-sm" onClick={() => setConfirmSend(i)}>{i.status === 'draft' ? tx("Send") : tx("Resend")}</button>}
                                        {i.status === 'sent' && <button className="btn btn-sm" onClick={() => setPaying(i)}>{tx("Mark paid")}</button>}
                                        {i.status === 'paid' && <button className="btn btn-sm" disabled={busy === `unpaid-${i.id}`} onClick={() => act(i, 'unpaid')}>{tx("Mark unpaid")}</button>}
                                        <RowMenu items={[
                                            (i.status === 'draft' || i.status === 'sent') && { label: tx("Edit"), onClick: () => setEditor({ invoiceId: i.id }) },
                                            { label: tx("Duplicate"), onClick: () => setEditor({ copyOf: i.id }) },
                                            i.status === 'draft' && { label: tx("Mark as sent (no email)"), onClick: () => act(i, 'marksent') },
                                            i.status !== 'cancelled' && i.status !== 'paid' && { label: tx("Cancel invoice"), danger: true, onClick: () => setConfirmAct({ inv: i, kind: 'cancel' }) },
                                            { label: i.status === 'draft' ? tx("Delete draft") : tx("Delete"), danger: true, onClick: () => setConfirmAct({ inv: i, kind: 'delete' }) },
                                        ]} />
                                    </td>}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
            {confirmAct && (
                <Dialog title={confirmAct.kind === 'cancel' ? tx("Cancel {0}?", confirmAct.inv.invoice_number) : tx("Delete {0}?", confirmAct.inv.invoice_number)} onClose={() => setConfirmAct(null)}
                    footer={<SaveFooter onCancel={() => setConfirmAct(null)} saving={busy === `${confirmAct.kind}-${confirmAct.inv.id}`} label={confirmAct.kind === 'cancel' ? tx("Cancel invoice") : tx("Delete")} onSave={() => act(confirmAct.inv, confirmAct.kind)} />}>
                    <p className="muted">{confirmAct.kind === 'cancel' ? tx("A cancelled invoice is void: it can't be edited or sent, and its PDF prints with a CANCELLED line. The number {0} is never reused.", confirmAct.inv.invoice_number) : confirmAct.inv.status === 'draft' ? tx("The draft is removed for good.") : tx("The invoice leaves your lists and totals. It can be restored from the app (Invoices → deleted).")}</p>
                </Dialog>
            )}
            {stats && <InvoiceStatsDialog onClose={() => setStats(false)} />}
            {paying && <MarkPaidDialog invoice={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); toast(tx("{0} marked paid", paying.invoice_number)); load(); }} />}
            {editor && <InvoiceEditor invoiceId={editor.invoiceId} copyOf={editor.copyOf} clientId={editor.clientId} readOnly={editor.readOnly} onClose={() => setEditor(null)} onDone={() => { setEditor(null); load(); }} />}
            {confirmSend && <SendDialog invoice={confirmSend} sending={busy === `send-${confirmSend.id}`} error={error} onClose={() => setConfirmSend(null)} onSend={recipients => act(confirmSend, 'send', recipients)} />}
        </>
    );
}

// Send: WHO receives it is on the screen before anything leaves. The client's
// primary address and the extra ones kept on the client, all ticked to start
// (the phone's send sheet). One address → it is simply shown.
function SendDialog({ invoice, sending, error, onClose, onSend }: { invoice: InvoiceRow; sending: boolean; error: string | null; onClose: () => void; onSend: (recipients?: string[]) => void }) {
    const { session, org } = useAuth();
    const [all, setAll] = useState<string[] | null>(null);
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const [loadError, setLoadError] = useState<string | null>(null);
    useEffect(() => {
        if (!session || !org) return;
        let stale = false;
        clientsApi.list(session.userId, org.organization_id, true).then(r => {
            if (stale) return;
            const c = r.clients.find(x => x.id === invoice.client_id);
            // No primary email → nowhere to send (the server says the same).
            const list = c?.email ? [c.email, ...(c.cc_emails ?? [])].filter(e => e && e.trim()) : [];
            const unique = [...new Map(list.map(e => [e.toLowerCase(), e])).values()];
            setAll(unique); setPicked(new Set(unique));
        }).catch(e => { if (!stale) { setAll([]); setLoadError(e instanceof ApiError ? e.message : tx("Could not load the client’s addresses")); } });
        return () => { stale = true; };
    }, [session, org, invoice.client_id]);
    const toggle = (e: string) => setPicked(p => { const n = new Set(p); if (n.has(e)) n.delete(e); else n.add(e); return n; });
    const chosen = (all ?? []).filter(e => picked.has(e));
    return (
        <Dialog title={tx("Send {0}?", invoice.invoice_number)} onClose={onClose}
            subtitle={tx('{0} to {1}.', money(invoice.total), invoice.client_name ?? tx('the client')) + ' ' + (invoice.status === 'draft' ? tx('If the draft is dated earlier, its issue date becomes today and the due date moves by the same number of days.') : tx('The client receives the PDF again.'))}
            footer={<SaveFooter onCancel={onClose} label={tx("Send")} saving={sending} disabled={chosen.length === 0} onSave={() => onSend(all && all.length > 1 ? chosen : undefined)} />}>
            <div className="eyebrow nopad">{tx("Send to")}</div>
            {all === null ? <SkeletonLines n={2} />
                : loadError ? <p className="error-line">{loadError}</p>
                : all.length === 0 ? <p className="caution">{tx("This client has no email; add one before sending.")}</p>
                : all.length === 1 ? <p><strong>{all[0]}</strong></p>
                : (
                    <>
                        {all.map(e => <label className="check" key={e}><input type="checkbox" checked={picked.has(e)} onChange={() => toggle(e)} /> {e}</label>)}
                        <p className="muted small">{tx("Untick anyone who should not receive this one. The addresses are kept on the client.")}</p>
                    </>
                )}
            <p className="muted">{tx("The email goes from invoices@clockinout.ca with your email as the reply address.")}</p>
            {error && <p className="error-line">{error}</p>}
        </Dialog>
    );
}

// How and when the client paid — the phone asks the same two things.
function MarkPaidDialog({ invoice, onClose, onDone }: { invoice: InvoiceRow; onClose: () => void; onDone: () => void }) {
    const { session, org } = useAuth();
    const [method, setMethod] = useState('e_transfer');
    const [date, setDate] = useState(() => { const d = new Date(); const p = (x: number) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    async function save() {
        if (!session || !org || !date) return;
        setSaving(true); setError(null);
        try { await orgApi.setInvoiceStatus(session.userId, org.organization_id, invoice.id, 'paid', method, date); onDone(); }
        catch (e) { setError(e instanceof ApiError ? e.message : tx("Could not save")); setSaving(false); }
    }
    return (
        <Dialog title={tx("Mark {0} as paid", invoice.invoice_number)} subtitle={tx('{0} from {1}.', money(invoice.total), invoice.client_name ?? tx('the client'))} onClose={onClose}
            footer={<SaveFooter onCancel={onClose} onSave={save} saving={saving} label={tx("Mark paid")} disabled={!date} />}>
            <label className="field"><span>{tx("Paid by")}</span>
                <select value={method} onChange={e => setMethod(e.target.value)}>
                    <option value="e_transfer">{tx("E-transfer")}</option><option value="cheque">{tx("Cheque")}</option><option value="cash">{tx("Cash")}</option><option value="card">{tx("Card")}</option><option value="other">{tx("Other")}</option>
                </select></label>
            <label className="field"><span>{tx("Date paid")}</span><input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
            {error && <p className="error-line">{error}</p>}
        </Dialog>
    );
}
