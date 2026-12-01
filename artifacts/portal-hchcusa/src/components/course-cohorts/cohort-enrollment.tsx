import {
  useGetPortalCourseCohorts,
  useEnrollInCourseCohort,
  useCancelCourseCohortEnrollment,
  getGetPortalCourseCohortsQueryKey,
  getGetAdminCourseCohortsQueryKey,
  getGetCourseCohortEnrollmentsQueryKey,
  type CourseCohort,
  type CourseInstructor,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CalendarCheck2, CalendarRange, CheckCircle2, Globe2, Loader2, RefreshCw, UserRound, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { useDialogReturnFocus } from "@/hooks/use-dialog-return-focus";
import { useState, type ReactNode } from "react";
import {
  LIST_POLL_MS,
  OFFERINGS,
  apiErrorMessage,
  firstStart,
  formatDay,
  formatDateTime,
  isConsultation,
  offeringLabel,
  serverNow,
} from "@/lib/course-cohorts";
import { SeatMeter, SessionList, StatusPill } from "./schedule";

type Pending = { cohort: CourseCohort; action: "enroll" | "cancel" } | null;

const unitsFor = (c: CourseCohort) =>
  isConsultation(c.offeringSlug)
    ? "the consultation"
    : c.sessions.length === 1
      ? "the class"
      : `all ${c.sessions.length} sessions`;

export function CohortEnrollment() {
  const { data, isLoading, isError, refetch, isFetching, dataUpdatedAt } = useGetPortalCourseCohorts({
    query: { queryKey: getGetPortalCourseCohortsQueryKey(), refetchInterval: LIST_POLL_MS },
  });
  const enroll = useEnrollInCourseCohort();
  const cancel = useCancelCourseCohortEnrollment();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [pending, setPending] = useState<Pending>(null);
  const { rememberFocus, restoreFocus } = useDialogReturnFocus("cohort-heading");
  const [announce, setAnnounce] = useState("");

  const invalidate = (cohortId: string) => {
    queryClient.invalidateQueries({ queryKey: getGetPortalCourseCohortsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetAdminCourseCohortsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetCourseCohortEnrollmentsQueryKey(cohortId) });
  };

  const confirm = () => {
    if (!pending) return;
    const { cohort, action } = pending;
    const opts = {
      onSuccess: (updated: CourseCohort) => {
        invalidate(cohort.id);
        const msg =
          action === "enroll"
            ? `${isConsultation(updated.offeringSlug) ? "Consultation booked" : "Seat reserved"} for ${unitsFor(updated)} of ${updated.title}. This portal is your confirmation; no email or calendar invite is sent.`
            : `Your booking for ${updated.title} was cancelled and ${unitsFor(updated)} was released.`;
        setAnnounce(msg);
        toast({ title: action === "enroll" ? (isConsultation(updated.offeringSlug) ? "Consultation booked" : "Enrollment confirmed") : "Booking cancelled", description: msg });
        setPending(null);
      },
      onError: (err: unknown) => {
        invalidate(cohort.id);
        toast({
          title: action === "enroll" ? "Could not enroll" : "Could not cancel",
          description: apiErrorMessage(err, "Please refresh and try again."),
          variant: "destructive",
        });
        setPending(null);
      },
    };
    if (action === "enroll") enroll.mutate({ cohortId: cohort.id }, opts);
    else cancel.mutate({ cohortId: cohort.id }, opts);
  };

  const busy = enroll.isPending || cancel.isPending;

  return (
    <section aria-labelledby="cohort-heading" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="cohort-heading" tabIndex={-1} className="scroll-mt-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded text-xl font-display font-medium flex items-center gap-2">
            <CalendarRange className="w-5 h-5 text-primary" aria-hidden="true" />
            Class Dates and Booking
          </h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Every HCHC offering is booked here in the portal. Courses are reserved as a whole: one enrollment holds
            your seat on every session. CNA consultations are private one-on-one appointments with a single seat.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          data-testid="button-refresh-cohorts"
          className="self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${isFetching ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />
          Refresh seats
        </Button>
      </div>

      <p className="sr-only" aria-live="polite">{announce}</p>

      <div className="rounded-lg border border-chart-3/40 bg-accent/60 px-4 py-3 text-xs text-accent-foreground leading-relaxed">
        Booking confirmation appears here in the portal only. No automatic emails or calendar invitations are
        sent. The legacy CPR Instructor Class RSVP page is a separate list; RSVPs there are not moved into these
        cohorts.
      </div>

      {isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2" aria-busy="true" aria-label="Loading course cohorts">
          {[0, 1].map((i) => (
            <div key={i} className="rounded-xl border border-border bg-card p-5 space-y-3">
              <div className="h-4 w-24 rounded bg-muted motion-safe:animate-pulse" />
              <div className="h-6 w-2/3 rounded bg-muted motion-safe:animate-pulse" />
              <div className="h-24 rounded bg-muted/70 motion-safe:animate-pulse" />
            </div>
          ))}
        </div>
      ) : isError || !data ? (
        <div role="alert" className="rounded-xl border border-destructive/20 bg-card p-8 text-center flex flex-col items-center gap-3">
          <AlertCircle className="w-9 h-9 text-destructive/60" aria-hidden="true" />
          <h3 className="text-lg font-medium">Could not load course dates</h3>
          <p className="text-sm text-muted-foreground">Your enrollments are unchanged. Try again in a moment.</p>
          <Button variant="outline" onClick={() => refetch()} data-testid="button-retry-cohorts">
            <RefreshCw className="w-4 h-4 mr-2" aria-hidden="true" /> Retry
          </Button>
        </div>
      ) : data.cohorts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center" data-testid="empty-cohorts">
          <CalendarRange className="w-10 h-10 mx-auto mb-3 text-muted-foreground/40" aria-hidden="true" />
          <h3 className="text-lg font-medium">Dates are TBA</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mt-1">
            No class dates or consultation times are published yet. When HCHC publishes them, they will appear here
            with every session, host, and location.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.cohorts.map((cohort) => (
            <CohortCard
              key={cohort.id}
              cohort={cohort}
              host={data.instructors.find((i) => i.id === cohort.instructorId)}
              nowMs={serverNow(data.serverTime, dataUpdatedAt)}
              busy={busy && pending?.cohort.id === cohort.id}
              onAction={(action) => {
                rememberFocus();
                setPending({ cohort, action });
              }}
            />
          ))}
        </div>
      )}

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && !busy && setPending(null)}>
        <AlertDialogContent onCloseAutoFocus={restoreFocus}>
          {pending && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {isConsultation(pending.cohort.offeringSlug)
                    ? pending.action === "enroll" ? "Book this private consultation?" : "Cancel your consultation?"
                    : pending.action === "enroll"
                      ? pending.cohort.sessions.length === 1 ? "Reserve a seat for this class?" : "Reserve a seat for every session?"
                      : "Cancel your enrollment?"}
                </AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2 text-sm">
                    <p>
                      {pending.action === "enroll"
                        ? isConsultation(pending.cohort.offeringSlug)
                          ? `You are booking ${pending.cohort.title}, a private 30-minute one-on-one appointment. This is not a course enrollment.`
                          : pending.cohort.sessions.length === 1
                            ? `You are enrolling in ${pending.cohort.title}. This reserves one seat for the class.`
                            : `You are enrolling in ${pending.cohort.title}. This reserves one seat on all ${pending.cohort.sessions.length} sessions together. You cannot pick individual days.`
                        : `This releases ${unitsFor(pending.cohort)} of ${pending.cohort.title}. Someone else may take it.`}
                    </p>
                    <ul className="max-h-40 overflow-auto rounded border border-border bg-muted/40 px-3 py-2 text-xs space-y-0.5">
                      {pending.cohort.sessions.map((s, i) => (
                        <li key={i}>
                          {pending.cohort.sessions.length > 1 ? `Day ${i + 1}: ` : ""}{formatDay(s.startsAt, pending.cohort.timezone)}
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs">Confirmation is shown in the portal only. No email or calendar invite is sent.</p>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy} data-testid="button-dialog-dismiss">Go back</AlertDialogCancel>
                <AlertDialogAction
                  disabled={busy}
                  data-testid="button-dialog-confirm"
                  className={pending.action === "cancel" ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""}
                  onClick={(e) => {
                    e.preventDefault();
                    confirm();
                  }}
                >
                  {busy && <Loader2 className="w-4 h-4 mr-2 motion-safe:animate-spin" aria-hidden="true" />}
                  {pending.action === "enroll"
                    ? isConsultation(pending.cohort.offeringSlug) ? "Book consultation" : pending.cohort.sessions.length === 1 ? "Enroll in class" : "Enroll for all sessions"
                    : "Cancel booking"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function CohortCard({
  cohort,
  host,
  nowMs,
  busy,
  onAction,
}: {
  cohort: CourseCohort;
  host?: CourseInstructor;
  nowMs: number;
  busy: boolean;
  onAction: (a: "enroll" | "cancel") => void;
}) {
  const start = firstStart(cohort);
  const started = start === null || start <= nowMs;
  const isCancelled = cohort.status === "cancelled";
  const mine = !isCancelled && cohort.myEnrollment?.status === "active";
  const full = cohort.activeEnrollmentCount >= cohort.capacity;
  const consult = isConsultation(cohort.offeringSlug);

  let footer: ReactNode;
  if (isCancelled) {
    footer = (
      <div role="status" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
        <XCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        <p>
          HCHC cancelled this {consult ? "consultation" : "entire course"}. No seat is held for anyone and none of these dates will take place.
          {cohort.myEnrollment ? " Your previous enrollment is no longer valid." : ""}
        </p>
      </div>
    );
  } else if (mine) {
    footer = (
      <div className="space-y-3">
        <div role="status" className="flex items-start gap-2 rounded-md border border-secondary/30 bg-secondary/10 p-3 text-sm">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-secondary" aria-hidden="true" />
          <p className="text-foreground">
            {consult ? "Your private consultation is booked." : cohort.sessions.length === 1 ? "You are enrolled in this class." : `You are enrolled for all ${cohort.sessions.length} sessions.`}
            {cohort.myEnrollment && (
              <span className="text-muted-foreground"> Confirmed {formatDateTime(cohort.myEnrollment.createdAt)}. Portal confirmation only.</span>
            )}
          </p>
        </div>
        {started ? (
          <p className="text-xs text-muted-foreground">{consult ? "This consultation has started" : "The course has started"}, so it can no longer be cancelled here.</p>
        ) : (
          <Button variant="outline" className="w-full" onClick={() => onAction("cancel")} disabled={busy} data-testid={`button-cancel-enrollment-${cohort.id}`}>
            {consult ? "Cancel my consultation" : "Cancel my enrollment"}
          </Button>
        )}
      </div>
    );
  } else {
    const reason =
      cohort.status !== "open"
        ? consult ? "This consultation time is no longer bookable." : "Enrollment is closed for this cohort."
        : started
          ? consult ? "This consultation time has passed." : "This course has already started."
          : full
            ? Number(cohort.capacity) === 1 ? "This time is already booked." : `All ${cohort.capacity} seats are taken.`
            : null;
    footer = reason ? (
      <p className="rounded-md bg-muted px-3 py-2.5 text-center text-sm text-muted-foreground" role="status">{reason}</p>
    ) : (
      <Button className="w-full" onClick={() => onAction("enroll")} disabled={busy} data-testid={`button-enroll-${cohort.id}`}>
        {busy ? <Loader2 className="w-4 h-4 mr-2 motion-safe:animate-spin" aria-hidden="true" /> : <CalendarCheck2 className="w-4 h-4 mr-2" aria-hidden="true" />}
        {consult ? "Book consultation" : cohort.sessions.length === 1 ? "Enroll in class" : `Enroll for all ${cohort.sessions.length} sessions`}
      </Button>
    );
  }

  return (
    <article
      data-testid={`card-cohort-${cohort.id}`}
      aria-labelledby={`cohort-${cohort.id}-title`}
      className={`flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-sm ${isCancelled ? "border-destructive/30 opacity-90" : mine ? "border-secondary/40" : "border-border"}`}
    >
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {OFFERINGS[cohort.offeringSlug]?.short ?? offeringLabel(cohort.offeringSlug)} · {consult ? "Private, 1 seat" : `${cohort.sessions.length} ${cohort.sessions.length === 1 ? "session" : "sessions"}`}
          </span>
          <StatusPill status={cohort.status} />
        </div>
        <h3 id={`cohort-${cohort.id}-title`} className={`text-xl font-display ${isCancelled ? "line-through decoration-destructive/50" : ""}`}>
          {cohort.title}
        </h3>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <UserRound className="w-3.5 h-3.5" aria-hidden="true" />
            Host: {host ? `${host.name}${host.state ? ` (${host.state})` : ""}` : "To be confirmed"}
          </span>
          <span className="flex items-center gap-1.5">
            <Globe2 className="w-3.5 h-3.5" aria-hidden="true" />
            Times shown in {cohort.timezone}
          </span>
        </div>
      </header>
      <SessionList sessions={cohort.sessions} timezone={cohort.timezone} />
      <SeatMeter count={cohort.activeEnrollmentCount} capacity={cohort.capacity} muted={isCancelled} />
      <div className="mt-auto border-t border-border pt-4">{footer}</div>
    </article>
  );
}
