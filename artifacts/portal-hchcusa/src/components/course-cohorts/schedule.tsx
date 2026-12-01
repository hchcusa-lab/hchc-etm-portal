import type { CourseSession } from "@workspace/api-client-react";
import { MapPin, MonitorPlay, Users } from "lucide-react";
import { formatDay, formatTime, tzAbbrev, STATUS_STYLES } from "@/lib/course-cohorts";

export function StatusPill({ status }: { status: string }) {
  const s = STATUS_STYLES[status] ?? { label: status, cls: "bg-muted text-muted-foreground border-border" };
  return (
    <span
      data-testid={`status-cohort-${status}`}
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${s.cls}`}
    >
      {s.label}
    </span>
  );
}

export function SeatMeter({ count, capacity, muted }: { count: number; capacity: number; muted?: boolean }) {
  const left = Math.max(0, capacity - count);
  return (
    <div className="space-y-1.5" data-testid="text-seat-count">
      <div className="flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5 font-medium text-foreground">
          <Users className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
          {count} of {capacity} {capacity === 1 ? "seat" : "seats"} taken
        </span>
        <span className="text-muted-foreground">{muted ? "Not enrolling" : left === 0 ? "Full" : `${left} open`}</span>
      </div>
      <div className="flex gap-1" aria-hidden="true">
        {Array.from({ length: capacity }).map((_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full ${
              i < count ? (muted ? "bg-muted-foreground/40" : "bg-primary") : "bg-muted"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

export function SessionList({ sessions, timezone }: { sessions: CourseSession[]; timezone: string }) {
  if (sessions.length === 0) {
    return <p className="text-sm text-muted-foreground">No dates scheduled yet.</p>;
  }
  return (
    <ol className="divide-y divide-border rounded-lg border border-border bg-background/60">
      {sessions.map((s, i) => (
        <li key={`${s.startsAt}-${i}`} className="grid grid-cols-[2.25rem_1fr] gap-3 px-3 py-2.5 sm:grid-cols-[2.25rem_11rem_1fr]">
          <span className="font-display text-lg leading-none text-muted-foreground pt-0.5">{String(i + 1).padStart(2, "0")}</span>
          <div className="text-sm">
            <p className="font-medium text-foreground">{formatDay(s.startsAt, timezone)}</p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {formatTime(s.startsAt, timezone)} – {formatTime(s.endsAt, timezone)} {tzAbbrev(s.startsAt, timezone)}
            </p>
          </div>
          <p className="col-start-2 sm:col-start-3 text-xs text-muted-foreground flex items-start gap-1.5 break-words">
            {s.kind === "video" ? (
              <MonitorPlay className="w-3.5 h-3.5 mt-0.5 shrink-0 text-secondary" aria-hidden="true" />
            ) : (
              <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            )}
            <span>
              <span className="sr-only">{s.kind === "video" ? "Video session: " : "Class location: "}</span>
              {s.location}
            </span>
          </p>
        </li>
      ))}
    </ol>
  );
}
