import { useGetPortalProviderSummary, getGetPortalProviderSummaryQueryKey, type ProviderSummary as ProviderSummaryData } from "@workspace/api-client-react";
import { CalendarDays, ExternalLink, GraduationCap, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const labels = { moodle: "Moodle", current_lms: "Legacy LMS", meetings: "Connected meetings" };
const states = { not_started: "Not started", in_progress: "In progress", completed: "Completed", unknown: "Progress unavailable" };

export function ProviderSummary({ provider }: { provider: ProviderSummaryData["provider"] }) {
  const { data, isLoading, isError, refetch } = useGetPortalProviderSummary(provider, {
    query: { queryKey: getGetPortalProviderSummaryQueryKey(provider), staleTime: 0, refetchInterval: 120_000, retry: false },
  });
  const Icon = provider === "meetings" ? CalendarDays : GraduationCap;
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-display font-medium flex items-center gap-2">
        <Icon className="w-5 h-5 text-primary" /> {labels[provider]}
      </h2>
      <p className="text-sm text-muted-foreground">Read-only provider records. Changes are managed in the connected workspace.</p>
      {isLoading ? (
        <div className="bg-card border border-border rounded-xl p-8 flex items-center gap-3" role="status">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading provider records…
        </div>
      ) : isError || !data || data.status !== "connected" ? (
        <div className="bg-card border border-border rounded-xl p-8 text-center space-y-3">
          <h3 className="font-medium">{data?.status === "disconnected" ? "Provider disconnected" : "Provider unavailable"}</h3>
          <p className="text-sm text-muted-foreground">
            {data?.status === "disconnected" ? "Ask an administrator to connect this provider." : "Provider records could not be loaded. Your records remain with the provider."}
          </p>
          <Button variant="outline" onClick={() => refetch()}>Retry</Button>
        </div>
      ) : (
        <div className="space-y-3">
          {data.courses.map((course) => (
            <article key={course.id} className="bg-card border border-border rounded-xl p-6 space-y-2">
              <h3 className="font-medium">{course.title}</h3>
              <p className="text-sm">{states[course.status]}</p>
              <p className="text-sm text-muted-foreground">
                {course.dueAt ? `Due ${new Date(course.dueAt).toLocaleString()}` : "No due date supplied by provider"}
              </p>
            </article>
          ))}
          {data.meetings.map((meeting) => (
            <article key={meeting.id} className="bg-card border border-border rounded-xl p-6 space-y-3">
              <h3 className="font-medium">{meeting.title}</h3>
              <p className="text-sm text-muted-foreground">
                {new Date(meeting.startsAt).toLocaleString()} – {new Date(meeting.endsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} (your local time)
              </p>
              {meeting.joinUrl ? (
                <a href={meeting.joinUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm text-primary underline">
                  Join meeting <ExternalLink className="w-4 h-4" />
                </a>
              ) : <p className="text-sm text-muted-foreground">Join link not supplied by provider</p>}
            </article>
          ))}
          {data.courses.length === 0 && data.meetings.length === 0 && (
            <div className="border border-dashed rounded-xl p-8 text-center text-muted-foreground">
              {provider === "meetings" ? "No upcoming provider meetings." : "No assigned provider courses."}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
