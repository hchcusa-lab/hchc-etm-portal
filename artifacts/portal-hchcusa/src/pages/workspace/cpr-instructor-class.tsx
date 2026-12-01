import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetCprSessions,
  useGetMyCprSignups,
  useGetAllCprSignups,
  useCreateCprSignup,
  useUpdateCprSignup,
  useGetPortalMe,
  exportCprSignups,
  getGetCprSessionsQueryKey,
  getGetMyCprSignupsQueryKey,
  getGetAllCprSignupsQueryKey,
} from "@workspace/api-client-react";
import type { CprSession, CprSignup, CprSignupInputSessionId, CprSignupInputType } from "@workspace/api-client-react";
import { AlertCircle, CheckCircle2, Download, Loader2, RefreshCw, Save, HeartPulse } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const C = { purple: "#3b0a57", gold: "#ffb703", green: "#1b5e20", line: "#e2dce8", head: "#efe8f5" };
const REFRESH = { staleTime: 30_000, refetchOnWindowFocus: true, refetchInterval: 60_000 } as const;
const TYPE_LABEL: Record<CprSignupInputType, string> = { etm: "Executive Team Member", hcp: "Healthcare professional", corp: "Corporate client" };

function fmtDate(iso: string) {
  const d = new Date(iso.slice(0, 10) + "T12:00:00");
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
const money = (n: number) => (n === 0 ? "Free" : "$" + n.toLocaleString("en-US"));
function errMsg(e: unknown) {
  const d = (e as { data?: { error?: string; message?: string } })?.data;
  return d?.error || d?.message || (e instanceof Error ? e.message : "") || "Something went wrong.";
}

function Skel({ h = 160 }: { h?: number }) {
  return <div className="animate-pulse rounded-[14px] border bg-white" style={{ height: h, borderColor: C.line }} />;
}
function ErrorBox({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-[#fdecea] p-4 text-sm text-[#b3261e]">
      <AlertCircle className="h-4 w-4" aria-hidden="true" />
      <span className="flex-1">{text}</span>
      <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 rounded-lg border border-[#b3261e]/40 px-3 py-1.5 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b3261e]">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
      </button>
    </div>
  );
}

const fieldCls = "w-full rounded-lg border border-[#ccc] bg-white px-3 py-2.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3b0a57]";
const labelCls = "mb-1 mt-2.5 block text-[13px] font-bold";
const th = "px-2.5 py-2 text-left text-xs font-semibold uppercase tracking-[.5px] whitespace-nowrap";
const td = "px-2.5 py-2 align-top";

export function CprInstructorClass() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: me } = useGetPortalMe();
  const catalogQ = useGetCprSessions({ query: { ...REFRESH, queryKey: getGetCprSessionsQueryKey() } });
  const mineQ = useGetMyCprSignups({ query: { ...REFRESH, queryKey: getGetMyCprSignupsQueryKey() } });
  const catalog = catalogQ.data;
  const allQ = useGetAllCprSignups({ query: { ...REFRESH, enabled: catalog?.canAdmin === true, queryKey: getGetAllCprSignupsQueryKey() } });
  const create = useCreateCprSignup();

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", credentials: "", email: "", phone: "", type: "etm" as CprSignupInputType });
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const prefilled = useRef(false);

  useEffect(() => {
    const prev = document.title;
    document.title = "CPR Instructor Class 2027 · HCHC Executive Portal";
    const meta = document.querySelector('meta[name="description"]');
    const prevDesc = meta?.getAttribute("content");
    meta?.setAttribute("content", "Reserve a seat in the HCHC 2027 CPR Instructor Class and track attendance.");
    return () => { document.title = prev; if (meta && prevDesc != null) meta.setAttribute("content", prevDesc); };
  }, []);

  useEffect(() => {
    if (me && !prefilled.current) {
      prefilled.current = true;
      setForm((f) => ({
        ...f,
        name: f.name || (me.profile.displayName ?? "").slice(0, 120),
        email: f.email || (me.verifiedEmail ?? "").slice(0, 254),
        phone: f.phone || (me.profile.professionalPhone ?? "").replace(/[^0-9+(). x-]/g, "").slice(0, 40),
      }));
    }
  }, [me]);

  const sessions = catalog?.sessions ?? [];
  const sessionOf = (id: string) => sessions.find((s) => s.id === id);
  const isFree = (s: CprSession) => !!catalog && catalog.today <= s.deadline;
  const mine = mineQ.data ?? [];
  const current = sessionId ? sessionOf(sessionId) : undefined;
  const price = current ? (isFree(current) ? 0 : current.prices[form.type]) : 0;

  function openForm(id: string) {
    setSessionId(id);
    setResult(null);
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      formRef.current?.querySelector<HTMLInputElement>("#cpr-name")?.focus({ preventScroll: true });
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!sessionId || create.isPending) return;
    const data = {
      session_id: sessionId as CprSignupInputSessionId,
      name: form.name.trim(), credentials: form.credentials.trim(),
      email: form.email.trim(), phone: form.phone.trim(), type: form.type,
    };
    create.mutate({ data }, {
      onSuccess: (s) => {
        const sess = sessionOf(s.session_id);
        const where = sess ? `${sess.state} (${sess.label})` : s.session_id;
        setResult({
          ok: true,
          text: `Your seat is reserved for ${where}. Price: ${money(s.price)}.` +
            (s.confirmation_sent ? ` A confirmation was sent to ${s.email}.` : ` The confirmation email to ${s.email} is pending; your seat is held regardless.`),
        });
        setSessionId(null);
        qc.invalidateQueries({ queryKey: getGetMyCprSignupsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetAllCprSignupsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetCprSessionsQueryKey() });
      },
      onError: (err) => {
        setResult({ ok: false, text: `${errMsg(err)} Please try again or email info@hchcusa.com.` });
        // A lost response may follow a successful reservation; refresh before another attempt.
        qc.invalidateQueries({ queryKey: getGetMyCprSignupsQueryKey() });
      },
    });
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const csv = await exportCprSignups({ responseType: "text" });
      const url = URL.createObjectURL(new Blob(["\uFEFF", String(csv)], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = "cpr_signups_2027.csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast({ variant: "destructive", title: "CSV export failed", description: errMsg(err) });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6" style={{ fontFamily: '"Poppins", var(--app-font-sans)' }}>
      <header className="flex items-center gap-4 rounded-2xl px-5 py-5 text-white sm:px-6" style={{ background: C.purple }}>
        <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl sm:flex" style={{ background: C.gold, color: C.purple }}>
          <HeartPulse className="h-6 w-6" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[2px]" style={{ color: "#7cf060" }}>HCHC Inc · Training Site</p>
          <h1 className="m-0 text-xl font-semibold sm:text-2xl">Become a Certified CPR Instructor · 2027</h1>
        </div>
      </header>

      <p className="text-sm text-[#555]">
        Pick a session and RSVP. The class is <b>free</b> when you RSVP by the date on the card. After that it is
        $499 for Executive Team Members, $799 for healthcare professionals and $1,199 for corporate clients.
        Alignment with the HCHC Inc Training Site is mandatory.
      </p>

      {catalogQ.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skel key={i} />)}</div>
      ) : catalogQ.isError ? (
        <ErrorBox text={`Sessions could not be loaded. ${errMsg(catalogQ.error)}`} onRetry={() => catalogQ.refetch()} />
      ) : sessions.length === 0 ? (
        <p className="rounded-xl border bg-white p-6 text-center text-sm text-[#666]" style={{ borderColor: C.line }}>No sessions are scheduled yet. Check back soon.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {sessions.map((s) => {
            const free = isFree(s);
            const taken = mine.some((m) => m.session_id === s.id);
            const selected = sessionId === s.id;
            return (
              <article key={s.id} data-testid={`card-session-${s.id}`} className="flex flex-col rounded-[14px] border bg-white p-4 transition-transform hover:-translate-y-0.5" style={{ borderColor: selected ? C.purple : C.line }}>
                <span className="mb-2 self-start rounded-full px-2.5 py-1 text-xs font-extrabold" style={{ background: C.gold, color: "#1d1d1f" }}>{s.state}</span>
                <h3 className="m-0 mb-1.5 text-lg font-semibold">{s.label}</h3>
                <p className="mb-3 text-sm text-[#666]">{s.dates}</p>
                <span className={`self-start rounded-full px-2.5 py-0.5 text-xs font-bold ${free ? "bg-[#e6f4ea] text-[#1b5e20]" : "bg-[#fdecea] text-[#b3261e]"}`}>
                  {free ? `Free if you RSVP by ${fmtDate(s.deadline)}` : `Free window closed ${fmtDate(s.deadline)}`}
                </span>
                <div className="flex-1" />
                <button
                  type="button" data-testid={`button-rsvp-${s.id}`} disabled={taken || mineQ.isLoading}
                  onClick={() => openForm(s.id)}
                  className="mt-3 w-full rounded-[10px] px-3.5 py-2.5 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default disabled:bg-[#bbb]"
                  style={taken ? undefined : { background: C.purple, outlineColor: C.gold }}
                >
                  {taken ? "You are signed up" : "RSVP for this session"}
                </button>
              </article>
            );
          })}
        </div>
      )}

      {current && (
        <form ref={formRef} onSubmit={submit} aria-labelledby="cpr-form-title" className="scroll-mt-20 rounded-[14px] border bg-white p-4 sm:p-5" style={{ borderColor: C.line }}>
          <h2 id="cpr-form-title" className="m-0 text-lg font-semibold" style={{ color: C.purple }}>RSVP · {current.state} · {current.label}</h2>
          <div className="grid gap-x-3 sm:grid-cols-2">
            <div><label htmlFor="cpr-name" className={labelCls}>Full name</label>
              <input id="cpr-name" data-testid="input-name" className={fieldCls} required maxLength={120} autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><label htmlFor="cpr-cred" className={labelCls}>Credentials</label>
              <input id="cpr-cred" data-testid="input-credentials" className={fieldCls} maxLength={120} placeholder="RN BSN, LPN, CNA" value={form.credentials} onChange={(e) => setForm({ ...form, credentials: e.target.value })} /></div>
            <div><label htmlFor="cpr-email" className={labelCls}>Email</label>
              <input id="cpr-email" data-testid="input-email" type="email" className={fieldCls} required maxLength={254} autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><label htmlFor="cpr-phone" className={labelCls}>Phone</label>
              <input id="cpr-phone" data-testid="input-phone" type="tel" className={fieldCls} maxLength={40} pattern={"[0-9+\\(\\). x\\-]*"} title="Digits, spaces and + ( ) . - x only" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          </div>
          <label htmlFor="cpr-type" className={labelCls}>I am signing up as</label>
          <select id="cpr-type" data-testid="select-type" className={fieldCls} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as CprSignupInputType })}>
            {(Object.keys(TYPE_LABEL) as CprSignupInputType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
          <p className="mt-3 text-sm text-[#555]" aria-live="polite" data-testid="text-price">
            {price === 0 ? <>You are inside the free window. <b>Your class is free.</b></> : <>The free window has closed. Your price is <b>{money(price)}</b>.</>}
            <span className="block text-xs text-[#777]">Final price is confirmed by the server when you submit. No payment is collected here.</span>
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button type="submit" data-testid="button-submit" disabled={create.isPending} className="inline-flex flex-1 items-center justify-center gap-2 rounded-[10px] px-3.5 py-2.5 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60" style={{ background: C.purple, outlineColor: C.gold }}>
              {create.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {create.isPending ? "Reserving..." : "Confirm my seat"}
            </button>
            <button type="button" onClick={() => setSessionId(null)} className="rounded-[10px] border px-3.5 py-2.5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3b0a57]" style={{ borderColor: C.line }}>Cancel</button>
          </div>
        </form>
      )}

      {result && (
        <div role={result.ok ? "status" : "alert"} data-testid="status-rsvp" className={`flex gap-2 rounded-[10px] px-3.5 py-2.5 text-sm ${result.ok ? "bg-[#e6f4ea] text-[#1b5e20]" : "bg-[#fdecea] text-[#b3261e]"}`}>
          {result.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
          <span>{result.text}</span>
        </div>
      )}

      <section aria-labelledby="mine-title">
        <h2 id="mine-title" className="mb-2 mt-7 text-lg font-semibold" style={{ color: C.purple }}>My sign-ups</h2>
        {mineQ.isLoading ? <Skel h={100} /> : mineQ.isError ? (
          <ErrorBox text={`Your sign-ups could not be loaded. ${errMsg(mineQ.error)}`} onRetry={() => mineQ.refetch()} />
        ) : (
          <div className="overflow-x-auto rounded-[14px] border bg-white" style={{ borderColor: C.line }}>
            <table className="w-full min-w-[560px] border-collapse text-sm">
              <thead style={{ background: C.head }}><tr><th className={th}>Session</th><th className={th}>RSVP date</th><th className={th}>Price</th><th className={th}>Paid</th><th className={th}>Status</th></tr></thead>
              <tbody>
                {mine.length === 0 ? (
                  <tr><td colSpan={5} className="px-2.5 py-5 text-center text-[#666]">No sign-ups yet. Pick a session above.</td></tr>
                ) : mine.map((m) => {
                  const s = sessionOf(m.session_id);
                  return (
                    <tr key={m.id} data-testid={`row-mine-${m.id}`} className="border-t" style={{ borderColor: C.line }}>
                      <td className={td}>{s ? `${s.state} · ${s.label}` : m.session_id}</td>
                      <td className={td}>{fmtDate(m.rsvp_date)}</td>
                      <td className={td}>{money(m.price)}</td>
                      <td className={td}>{m.price === 0 ? "Not required" : m.paid ? "Yes" : "Not yet"}</td>
                      <td className={td}>{m.certified ? "Certified" : "Seat reserved"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {catalog?.canAdmin && (
        <section aria-labelledby="all-title">
          <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
            <h2 id="all-title" className="m-0 text-lg font-semibold" style={{ color: C.purple }}>All sign-ups (admin)</h2>
            <button type="button" data-testid="button-export" onClick={exportCsv} disabled={exporting} className="inline-flex items-center gap-2 rounded-[10px] px-3.5 py-2 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60" style={{ background: C.purple, outlineColor: C.gold }}>
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />} Download CSV
            </button>
          </div>
          <p className="mt-1 text-xs text-[#666]">Notes are for logistics only. Do not enter patient or health information.</p>
          <div className="mt-3">
            {allQ.isLoading ? <Skel h={160} /> : allQ.isError ? (
              <ErrorBox text={`All sign-ups could not be loaded. ${errMsg(allQ.error)}`} onRetry={() => allQ.refetch()} />
            ) : (
              <div className="overflow-x-auto rounded-[14px] border bg-white" style={{ borderColor: C.line }}>
                <table className="w-full min-w-[1100px] border-collapse text-sm">
                  <thead style={{ background: C.head }}><tr>
                    {["Name", "Credentials", "Email", "Session", "RSVP", "Price", "Paid", "Fri", "Sat", "Sun", "Certified", "Email delivery", "Notes"].map((h) => <th key={h} className={th}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {(allQ.data ?? []).length === 0 ? (
                      <tr><td colSpan={13} className="px-2.5 py-5 text-center text-[#666]">No sign-ups have been recorded yet.</td></tr>
                    ) : (allQ.data ?? []).map((m) => <AdminRow key={m.id} m={m} sessionLabel={sessionOf(m.session_id)?.state ?? m.session_id} />)}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

type Flag = "paid" | "attended_fri" | "attended_sat" | "attended_sun" | "certified";
const FLAGS: { key: Flag; label: string }[] = [
  { key: "paid", label: "Paid" }, { key: "attended_fri", label: "Attended Friday" },
  { key: "attended_sat", label: "Attended Saturday" }, { key: "attended_sun", label: "Attended Sunday" },
  { key: "certified", label: "Certified" },
];

function AdminRow({ m, sessionLabel }: { m: CprSignup; sessionLabel: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const update = useUpdateCprSignup();
  const [notes, setNotes] = useState(m.notes ?? "");
  const savedNotes = useRef(m.notes ?? "");
  useEffect(() => {
    if (notes === savedNotes.current) { setNotes(m.notes ?? ""); }
    savedNotes.current = m.notes ?? "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.notes]);

  function patch(data: Partial<Record<Flag, boolean>> & { notes?: string }, label: string) {
    update.mutate({ id: m.id, data }, {
      onSuccess: (row) => {
        qc.setQueryData<CprSignup[]>(getGetAllCprSignupsQueryKey(), (old) => old?.map((r) => (r.id === row.id ? row : r)));
        qc.invalidateQueries({ queryKey: getGetAllCprSignupsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetMyCprSignupsQueryKey() });
        if (data.notes !== undefined) { savedNotes.current = row.notes; toast({ title: "Notes saved", description: m.name }); }
      },
      onError: (err) => toast({ variant: "destructive", title: `Could not update ${label}`, description: errMsg(err) }),
    });
  }

  const emailPending = !m.confirmation_sent || !m.notice_sent;
  const dirty = notes !== (m.notes ?? "");
  return (
    <tr data-testid={`row-signup-${m.id}`} className="border-t" style={{ borderColor: C.line }}>
      <td className={`${td} font-medium`}>{m.name}</td>
      <td className={td}>{m.credentials}</td>
      <td className={`${td} break-all`}>{m.email}</td>
      <td className={td}>{sessionLabel}</td>
      <td className={`${td} whitespace-nowrap`}>{fmtDate(m.rsvp_date)}</td>
      <td className={td}>{money(m.price)}</td>
      {FLAGS.map((f) => (
        <td key={f.key} className={`${td} text-center`}>
          <input type="checkbox" data-testid={`checkbox-${f.key}-${m.id}`} aria-label={`${f.label} for ${m.name}`} checked={m[f.key]} disabled={update.isPending}
            onChange={(e) => patch({ [f.key]: e.target.checked }, f.label.toLowerCase())}
            className="h-4 w-4 cursor-pointer accent-[#3b0a57] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b0a57]" />
        </td>
      ))}
      <td className={`${td} whitespace-nowrap text-xs`}>
        {emailPending
          ? <span className="rounded-full bg-[#fff4e0] px-2 py-0.5 font-bold text-[#8a5a00]">Delivery pending</span>
          : <span className="rounded-full bg-[#e6f4ea] px-2 py-0.5 font-bold text-[#1b5e20]">Sent</span>}
      </td>
      <td className={`${td} min-w-[220px]`}>
        <textarea id={`notes-${m.id}`} aria-label={`Notes for ${m.name} (no patient information)`} data-testid={`input-notes-${m.id}`} rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Logistics only, no patient info" className={`${fieldCls} py-1.5 text-xs`} />
        <button type="button" data-testid={`button-save-notes-${m.id}`} disabled={!dirty || update.isPending} onClick={() => patch({ notes }, "notes")}
          className="mt-1 inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#ffb703] disabled:opacity-40" style={{ background: C.green }}>
          <Save className="h-3 w-3" aria-hidden="true" /> Save notes
        </button>
      </td>
    </tr>
  );
}
