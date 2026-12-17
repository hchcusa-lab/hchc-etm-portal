import { useState } from "react";
import { useDialogReturnFocus } from "@/hooks/use-dialog-return-focus";
import {
  useGetAdminCourseCohorts,
  useCreateCourseCohort,
  useUpdateCourseCohort,
  useUpdateCourseCohortStatus,
  useGetCourseCohortEnrollments,
  getGetAdminCourseCohortsQueryKey,
  getGetPortalCourseCohortsQueryKey,
  getGetCourseCohortEnrollmentsQueryKey,
  type CourseCohort,
  type CourseCohortInput,
  type CourseInstructor,
  type CourseSession,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CalendarPlus, ClipboardList, Lock, Pencil, Plus, RefreshCw, Rocket, Trash2, Unlock, XCircle, Loader2, Globe2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  LIST_POLL_MS,
  OFFERINGS,
  OFFERING_ORDER,
  VIDEO_LOCATION_DEFAULT,
  apiErrorMessage,
  browserTimezone,
  firstStart,
  formatDateTime,
  isConsultation,
  isoToLocalInput,
  localInputToIso,
  offeringLabel,
  scheduleIssues,
  serverNow,
  sessionShape,
  type OfferingSlug,
} from "@/lib/course-cohorts";
import { SeatMeter, SessionList, StatusPill } from "@/components/course-cohorts/schedule";

const selectCls =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

type StatusTarget = "open" | "closed" | "cancelled";
type StatusPending = { cohort: CourseCohort; status: StatusTarget; reopen?: boolean } | null;

export function AdminCourseCohorts() {
  const { data, isLoading, isError, refetch, isFetching, dataUpdatedAt } = useGetAdminCourseCohorts({
    query: { queryKey: getGetAdminCourseCohortsQueryKey(), refetchInterval: LIST_POLL_MS },
  });
  const updateStatus = useUpdateCourseCohortStatus();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [editor, setEditor] = useState<{ cohort: CourseCohort | null } | null>(null);
  const [statusPending, setStatusPending] = useState<StatusPending>(null);
  const [rosterId, setRosterId] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const { rememberFocus, restoreFocus } = useDialogReturnFocus("course-cohorts-title");

  const nowMs = serverNow(data?.serverTime, dataUpdatedAt);

  const invalidate = (cohortId?: string) => {
    queryClient.invalidateQueries({ queryKey: getGetAdminCourseCohortsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetPortalCourseCohortsQueryKey() });
    if (cohortId) queryClient.invalidateQueries({ queryKey: getGetCourseCohortEnrollmentsQueryKey(cohortId) });
  };

  const runStatus = () => {
    if (!statusPending) return;
    const { cohort, status } = statusPending;
    updateStatus.mutate(
      { cohortId: cohort.id, data: { status } },
      {
        onSuccess: (updated) => {
          invalidate(cohort.id);
          const verb = status === "open" ? "is open for enrollment" : status === "closed" ? "is closed to new enrollment" : "was cancelled for everyone";
          toast({ title: "Cohort updated", description: `${updated.title} ${verb}.` });
          setStatusPending(null);
        },
        onError: (err) => {
          invalidate(cohort.id);
          toast({ title: "Status change failed", description: apiErrorMessage(err, "Please try again."), variant: "destructive" });
          setStatusPending(null);
        },
      },
    );
  };

  const cohorts = data?.cohorts ?? [];
  const visible = filter === "all" ? cohorts : cohorts.filter((c) => c.status === filter);
  const rosterCohort = cohorts.find((c) => c.id === rosterId) ?? null;

  return (
    <div className="space-y-8 pb-12">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 id="course-cohorts-title" tabIndex={-1} className="text-3xl font-display font-medium mb-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Course Cohorts</h1>
          <p className="text-muted-foreground max-w-2xl">
            Schedule every portal offering: CPR / BLS Provider classes (one 6-hour session, 8 seats), CPR Instructor
            and CNA multi-day cohorts, and private 30-minute CNA consultations (one seat each). One enrollment holds a
            seat on every session. Legacy CPR RSVPs stay on their own page and are not migrated.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => refetch()} disabled={isFetching} data-testid="button-refresh-admin-cohorts">
            <RefreshCw className={`w-4 h-4 mr-2 ${isFetching ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </Button>
          <Button onClick={() => { rememberFocus(); setEditor({ cohort: null }); }} disabled={!data} data-testid="button-new-cohort">
            <Plus className="w-4 h-4 mr-2" aria-hidden="true" /> New draft
          </Button>
        </div>
      </header>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading cohorts">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-28 rounded-xl border border-border bg-card motion-safe:animate-pulse" />
          ))}
        </div>
      ) : isError || !data ? (
        <div role="alert" className="rounded-xl border border-destructive/20 bg-card p-8 text-center flex flex-col items-center gap-3">
          <AlertCircle className="w-9 h-9 text-destructive/60" aria-hidden="true" />
          <h2 className="text-lg font-medium">Could not load cohorts</h2>
          <Button variant="outline" onClick={() => refetch()} data-testid="button-retry-admin-cohorts">
            <RefreshCw className="w-4 h-4 mr-2" aria-hidden="true" /> Retry
          </Button>
        </div>
      ) : (
        <>
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
            {["all", "draft", "open", "closed", "cancelled"].map((f) => {
              const count = f === "all" ? cohorts.length : cohorts.filter((c) => c.status === f).length;
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  data-testid={`filter-${f}`}
                  className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                    filter === f ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f} <span className="tabular-nums opacity-70">{count}</span>
                </button>
              );
            })}
          </div>

          {visible.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
              <CalendarPlus className="w-10 h-10 mx-auto mb-3 text-muted-foreground/40" aria-hidden="true" />
              <h2 className="text-lg font-medium">{cohorts.length === 0 ? "No cohorts yet" : `No ${filter} cohorts`}</h2>
              <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
                Class and consultation dates are TBA. Create a draft when a host and dates are confirmed; drafts stay private
                until you open enrollment.
              </p>
              {cohorts.length === 0 && (
                <Button className="mt-4" onClick={() => { rememberFocus(); setEditor({ cohort: null }); }} data-testid="button-empty-new-cohort">
                  <Plus className="w-4 h-4 mr-2" aria-hidden="true" /> Create first draft
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {visible.map((c) => (
                <AdminCohortRow
                  key={c.id}
                  cohort={c}
                  host={data.instructors.find((i) => i.id === c.instructorId)}
                  nowMs={nowMs}
                  rosterOpen={rosterId === c.id}
                  onEdit={() => { rememberFocus(); setEditor({ cohort: c }); }}
                  onStatus={(status, reopen) => { rememberFocus(); setStatusPending({ cohort: c, status, reopen }); }}
                  onRoster={() => setRosterId(rosterId === c.id ? null : c.id)}
                />
              ))}
            </div>
          )}

          {rosterCohort && <RosterPanel cohort={rosterCohort} onClose={() => setRosterId(null)} />}
        </>
      )}

      {editor && data && (
        <CohortEditor
          cohort={editor.cohort}
          instructors={data.instructors}
          nowMs={nowMs}
          onClose={() => setEditor(null)}
          onReturnFocus={restoreFocus}
          onSaved={(id) => invalidate(id)}
        />
      )}

      <AlertDialog open={!!statusPending} onOpenChange={(o) => !o && !updateStatus.isPending && setStatusPending(null)}>
        <AlertDialogContent onCloseAutoFocus={restoreFocus}>
          {statusPending && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {statusPending.status === "cancelled"
                    ? isConsultation(statusPending.cohort.offeringSlug) ? "Cancel this consultation slot?" : "Cancel this entire course?"
                    : statusPending.status === "closed"
                      ? "Close enrollment?"
                      : statusPending.reopen
                        ? "Reopen enrollment?"
                        : "Open enrollment?"}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {statusPending.status === "cancelled"
                    ? `${statusPending.cohort.title} will be cancelled for ${statusPending.cohort.activeEnrollmentCount} booked member${statusPending.cohort.activeEnrollmentCount === 1 ? "" : "s"}. Members will see it as cancelled in the portal; no email is sent automatically, so contact them directly. This cannot be undone.`
                    : statusPending.status === "closed"
                      ? `New members will not be able to enroll in ${statusPending.cohort.title}. Existing enrollments are kept.`
                      : `${statusPending.cohort.title} becomes visible to members, who can ${isConsultation(statusPending.cohort.offeringSlug) ? "book this private consultation slot" : statusPending.cohort.sessions.length === 1 ? "reserve a seat for the class" : `reserve a seat for all ${statusPending.cohort.sessions.length} sessions`}. ${statusPending.reopen ? "" : "The schedule can no longer be edited after opening."}`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={updateStatus.isPending}>Go back</AlertDialogCancel>
                <AlertDialogAction
                  disabled={updateStatus.isPending}
                  data-testid="button-confirm-status"
                  className={statusPending.status === "cancelled" ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""}
                  onClick={(e) => {
                    e.preventDefault();
                    runStatus();
                  }}
                >
                  {updateStatus.isPending && <Loader2 className="w-4 h-4 mr-2 motion-safe:animate-spin" aria-hidden="true" />}
                  {statusPending.status === "cancelled" ? "Cancel course" : statusPending.status === "closed" ? "Close enrollment" : "Open enrollment"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AdminCohortRow({
  cohort,
  host,
  nowMs,
  rosterOpen,
  onEdit,
  onStatus,
  onRoster,
}: {
  cohort: CourseCohort;
  host?: CourseInstructor;
  nowMs: number;
  rosterOpen: boolean;
  onEdit: () => void;
  onStatus: (s: StatusTarget, reopen?: boolean) => void;
  onRoster: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const start = firstStart(cohort);
  const future = start !== null && start > nowMs;
  const issues = cohort.status === "draft" ? scheduleIssues(cohort.offeringSlug, cohort.timezone, cohort.sessions, nowMs) : [];

  return (
    <article data-testid={`row-cohort-${cohort.id}`} className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{offeringLabel(cohort.offeringSlug)}</span>
            <StatusPill status={cohort.status} />
          </div>
          <h2 className="text-xl font-display break-words">{cohort.title}</h2>
          <p className="text-xs text-muted-foreground">
            Host {host ? `${host.name}${host.state ? ` (${host.state})` : ""}` : "unassigned"} · {cohort.timezone} ·{" "}
            {cohort.sessions.length} session{cohort.sessions.length === 1 ? "" : "s"} · {Number(cohort.capacity) === 1 ? "private, 1 seat" : `${cohort.capacity} seats`}
            {start !== null && ` · starts ${formatDateTime(new Date(start).toISOString())} your time`}
          </p>
        </div>
        <div className="w-full lg:w-56 shrink-0">
          <SeatMeter count={cohort.activeEnrollmentCount} capacity={cohort.capacity} muted={cohort.status === "cancelled"} />
        </div>
      </div>

      {cohort.status === "draft" && issues.length > 0 && (
        <div className="rounded-md border border-chart-3/40 bg-accent/60 px-3 py-2 text-xs text-accent-foreground">
          <p className="font-medium mb-1">Not ready to open:</p>
          <ul className="list-disc list-inside space-y-0.5">
            {issues.slice(0, 4).map((i) => <li key={i}>{i}</li>)}
            {issues.length > 4 && <li>{issues.length - 4} more</li>}
          </ul>
        </div>
      )}

      {expanded && <SessionList sessions={cohort.sessions} timezone={cohort.timezone} />}

      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <Button variant="ghost" size="sm" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} data-testid={`button-toggle-dates-${cohort.id}`}>
          {expanded ? "Hide dates" : "Show dates"}
        </Button>
        <Button variant="outline" size="sm" onClick={onRoster} aria-expanded={rosterOpen} data-testid={`button-roster-${cohort.id}`}>
          <ClipboardList className="w-4 h-4 mr-2" aria-hidden="true" /> {rosterOpen ? "Hide roster" : "Roster"}
        </Button>
        {cohort.status === "draft" && (
          <>
            <Button variant="outline" size="sm" onClick={onEdit} data-testid={`button-edit-${cohort.id}`}>
              <Pencil className="w-4 h-4 mr-2" aria-hidden="true" /> Edit schedule
            </Button>
            <Button size="sm" onClick={() => onStatus("open")} disabled={issues.length > 0} data-testid={`button-open-${cohort.id}`}>
              <Rocket className="w-4 h-4 mr-2" aria-hidden="true" /> Open enrollment
            </Button>
          </>
        )}
        {cohort.status === "open" && (
          <Button variant="outline" size="sm" onClick={() => onStatus("closed")} data-testid={`button-close-${cohort.id}`}>
            <Lock className="w-4 h-4 mr-2" aria-hidden="true" /> Close enrollment
          </Button>
        )}
        {cohort.status === "closed" && (
          <Button variant="outline" size="sm" onClick={() => onStatus("open", true)} disabled={!future} title={future ? undefined : "Course has started"} data-testid={`button-reopen-${cohort.id}`}>
            <Unlock className="w-4 h-4 mr-2" aria-hidden="true" /> Reopen
          </Button>
        )}
        {cohort.status !== "cancelled" && (
          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive hover:bg-destructive/10 sm:ml-auto" onClick={() => onStatus("cancelled")} data-testid={`button-cancel-cohort-${cohort.id}`}>
            <XCircle className="w-4 h-4 mr-2" aria-hidden="true" /> Cancel course
          </Button>
        )}
      </div>
    </article>
  );
}

function RosterPanel({ cohort, onClose }: { cohort: CourseCohort; onClose: () => void }) {
  const { data, isLoading, isError, refetch } = useGetCourseCohortEnrollments(cohort.id, {
    query: { queryKey: getGetCourseCohortEnrollmentsQueryKey(cohort.id), enabled: !!cohort.id },
  });
  const active = data?.filter((e) => e.status === "active").length ?? 0;
  return (
    <section aria-labelledby="roster-title" className="rounded-xl border border-primary/20 bg-card p-5 shadow-sm space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="roster-title" className="text-lg font-display">Private roster: {cohort.title}</h2>
          <p className="text-xs text-muted-foreground">Visible to administrators only. {active} active of {cohort.capacity} {Number(cohort.capacity) === 1 ? "seat" : "seats"}.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose} data-testid="button-close-roster">Close</Button>
      </div>
      {isLoading ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-10 rounded bg-muted motion-safe:animate-pulse" />)}
        </div>
      ) : isError || !data ? (
        <div role="alert" className="flex items-center gap-3 text-sm">
          <AlertCircle className="w-4 h-4 text-destructive" aria-hidden="true" /> Could not load roster.
          <Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button>
        </div>
      ) : data.length === 0 ? (
        <p className="text-sm text-muted-foreground">No one has enrolled yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground border-b border-border">
                <th className="py-2 pr-4 font-medium">Member</th>
                <th className="py-2 pr-4 font-medium">Email</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 font-medium">Enrolled</th>
              </tr>
            </thead>
            <tbody>
              {data.map((e) => (
                <tr key={e.id} className="border-b border-border/60 last:border-0" data-testid={`row-roster-${e.id}`}>
                  <td className="py-2 pr-4 font-medium">{e.memberName}</td>
                  <td className="py-2 pr-4 text-muted-foreground break-all">{e.memberEmail}</td>
                  <td className="py-2 pr-4">
                    <span className={e.status === "active" && cohort.status !== "cancelled" ? "text-secondary font-medium" : "text-muted-foreground"}>
                      {cohort.status === "cancelled" ? "Course cancelled" : e.status === "active" ? "Active" : "Withdrew"}
                    </span>
                  </td>
                  <td className="py-2 text-muted-foreground whitespace-nowrap">{formatDateTime(e.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

type DraftSession = { start: string; location: string };

function CohortEditor({
  cohort,
  instructors,
  nowMs,
  onClose,
  onSaved,
  onReturnFocus,
}: {
  cohort: CourseCohort | null;
  instructors: CourseInstructor[];
  nowMs: number;
  onClose: () => void;
  onSaved: (id: string) => void;
  onReturnFocus: (event: Event) => void;
}) {
  const create = useCreateCourseCohort();
  const update = useUpdateCourseCohort();
  const { toast } = useToast();
  const localTz = browserTimezone();
  const [title, setTitle] = useState(cohort?.title ?? "");
  const [slug, setSlug] = useState<OfferingSlug>(cohort?.offeringSlug ?? "cpr-instructor");
  const [timezone, setTimezone] = useState(cohort?.timezone ?? localTz);
  const [instructorId, setInstructorId] = useState(cohort?.instructorId ?? instructors[0]?.id ?? "");
  const [rows, setRows] = useState<DraftSession[]>(
    cohort?.sessions.length
      ? cohort.sessions.map((s) => ({ start: isoToLocalInput(s.startsAt), location: s.location }))
      : [{ start: "", location: "" }],
  );
  const [formError, setFormError] = useState<string | null>(null);

  const maxRows = OFFERINGS[slug]?.days ?? 14;
  const pending = create.isPending || update.isPending;

  const built: CourseSession[] = rows.flatMap((r, i) => {
    const iso = localInputToIso(r.start);
    if (!iso) return [];
    const shape = sessionShape(slug, i);
    return [{ startsAt: iso, endsAt: new Date(Date.parse(iso) + shape.minutes * 60000).toISOString(), kind: shape.kind, location: r.location.trim() }];
  });
  const readiness = scheduleIssues(slug, timezone, built, nowMs);

  const setRow = (i: number, patch: Partial<DraftSession>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const fillTemplate = () => {
    setRows((rs) => {
      const next = rs.slice(0, maxRows);
      while (next.length < maxRows) next.push({ start: "", location: "" });
      return next.map((r, i) => (sessionShape(slug, i).kind === "video" && !r.location ? { ...r, location: VIDEO_LOCATION_DEFAULT } : r));
    });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) return setFormError("Add a title.");
    if (!instructorId) return setFormError("Choose a host instructor.");
    if (!timezone.trim()) return setFormError("Add the course timezone.");
    if (rows.length > maxRows) return setFormError(`${offeringLabel(slug)} allows at most ${maxRows} sessions.`);
    if (rows.some((r) => !r.start || !localInputToIso(r.start))) return setFormError("Every session row needs a start date and time, or remove empty rows.");
    if (rows.some((r) => !r.location.trim())) return setFormError("Every session needs a location.");
    const payload: CourseCohortInput = { title: title.trim(), offeringSlug: slug, timezone: timezone.trim(), instructorId, sessions: built };
    const opts = {
      onSuccess: (saved: CourseCohort) => {
        onSaved(saved.id);
        toast({ title: cohort ? "Draft saved" : "Draft created", description: `${saved.title} is saved as a private draft.` });
        onClose();
      },
      onError: (err: unknown) => setFormError(apiErrorMessage(err, "Could not save the draft.")),
    };
    if (cohort) update.mutate({ cohortId: cohort.id, data: payload }, opts);
    else create.mutate({ data: payload }, opts);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent onCloseAutoFocus={onReturnFocus} className="max-w-3xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{cohort ? "Edit draft schedule" : "New draft"}</DialogTitle>
          <DialogDescription>Drafts can be incomplete. Opening enrollment requires the full schedule.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-5" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cohort-title">Title</Label>
              <Input id="cohort-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} data-testid="input-cohort-title" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cohort-offering">Course</Label>
              <select id="cohort-offering" className={selectCls} value={slug} onChange={(e) => {
                const next = e.target.value as OfferingSlug;
                setSlug(next);
                const cap = OFFERINGS[next]?.days ?? 14;
                setRows((rs) => (rs.length > cap ? rs.slice(0, cap) : rs));
              }} data-testid="select-cohort-offering">
                {OFFERING_ORDER.map((o) => (
                  <option key={o} value={o}>{OFFERINGS[o].label}</option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">{OFFERINGS[slug]?.summary}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cohort-host">Host instructor</Label>
              <select id="cohort-host" className={selectCls} value={instructorId} onChange={(e) => setInstructorId(e.target.value)} data-testid="select-cohort-host">
                {instructors.length === 0 && <option value="">No instructors available</option>}
                {instructors.map((i) => (
                  <option key={i.id} value={i.id}>{i.name}{i.state ? ` (${i.state})` : ""}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cohort-tz">Course timezone (where the class meets)</Label>
              <Input id="cohort-tz" value={timezone} maxLength={80} list="tz-options" onChange={(e) => setTimezone(e.target.value)} aria-describedby="cohort-tz-help" data-testid="input-cohort-timezone" />
              <datalist id="tz-options">
                {["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"].map((z) => <option key={z} value={z} />)}
              </datalist>
              <p id="cohort-tz-help" className="text-xs text-muted-foreground">Members see dates in this zone. IANA name, for example America/Denver.</p>
            </div>
          </div>

          <fieldset className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-sm font-medium">Sessions ({rows.length} of {maxRows})</legend>
              <Button type="button" variant="outline" size="sm" onClick={fillTemplate} data-testid="button-fill-template">
                {maxRows === 1 ? "Use single-session template" : `Use ${maxRows}-session template`}
              </Button>
            </div>
            <p className="flex items-start gap-1.5 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
              <Globe2 className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
              Enter start times in your browser timezone ({localTz}). They are converted to UTC when saved; end time is derived from the course length.
            </p>
            <ol className="space-y-2">
              {rows.map((r, i) => {
                const shape = sessionShape(slug, i);
                const iso = localInputToIso(r.start);
                return (
                  <li key={i} className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[3rem_1fr_1.4fr_auto] sm:items-end">
                    <div className="text-xs">
                      <span className="font-display text-lg text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                      <span className="block capitalize text-muted-foreground">{shape.kind}</span>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`s-start-${i}`} className="text-xs">Start ({localTz})</Label>
                      <Input id={`s-start-${i}`} type="datetime-local" value={r.start} onChange={(e) => setRow(i, { start: e.target.value })} data-testid={`input-session-start-${i}`} />
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {shape.minutes >= 60 ? `${shape.minutes / 60} hr` : `${shape.minutes} min`}{iso ? ` · ends ${new Intl.DateTimeFormat("en-US", { timeStyle: "short" }).format(new Date(Date.parse(iso) + shape.minutes * 60000))} local` : ""}{iso ? ` · ${new Intl.DateTimeFormat("en-US", { timeZone: isValidTz(timezone) ? timezone : "UTC", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso))} course time` : ""}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`s-loc-${i}`} className="text-xs">{shape.kind === "video" ? "Video platform" : "Location"}</Label>
                      <Input id={`s-loc-${i}`} value={r.location} maxLength={300} placeholder={shape.kind === "video" ? VIDEO_LOCATION_DEFAULT : "Street address, room"} onChange={(e) => setRow(i, { location: e.target.value })} data-testid={`input-session-location-${i}`} />
                      <p className="text-[11px] text-transparent select-none" aria-hidden="true">.</p>
                    </div>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Remove session ${i + 1}`} disabled={rows.length <= 1} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="mb-5" data-testid={`button-remove-session-${i}`}>
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </li>
                );
              })}
            </ol>
            <Button type="button" variant="outline" size="sm" disabled={rows.length >= maxRows} onClick={() => setRows((rs) => [...rs, { start: "", location: sessionShape(slug, rs.length).kind === "video" ? VIDEO_LOCATION_DEFAULT : "" }])} data-testid="button-add-session">
              <Plus className="w-4 h-4 mr-2" aria-hidden="true" /> Add session
            </Button>
          </fieldset>

          <div className={`rounded-md border px-3 py-2 text-xs ${readiness.length ? "border-chart-3/40 bg-accent/60 text-accent-foreground" : "border-secondary/30 bg-secondary/10 text-foreground"}`} aria-live="polite">
            {readiness.length === 0 ? "Schedule meets opening requirements." : (
              <>
                <p className="font-medium mb-1">Saveable as a draft. Before opening:</p>
                <ul className="list-disc list-inside space-y-0.5">{readiness.slice(0, 5).map((m) => <li key={m}>{m}</li>)}</ul>
              </>
            )}
          </div>

          {formError && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /> {formError}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Discard</Button>
            <Button type="submit" disabled={pending} data-testid="button-save-cohort">
              {pending && <Loader2 className="w-4 h-4 mr-2 motion-safe:animate-spin" aria-hidden="true" />}
              Save draft
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function isValidTz(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
