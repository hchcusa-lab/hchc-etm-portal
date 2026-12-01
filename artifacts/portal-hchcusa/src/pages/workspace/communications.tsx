import {
  useGetPortalAnnouncements,
  useMarkPortalAnnouncementRead,
  getGetPortalAnnouncementsQueryKey,
  useGetPortalMeetings,
  useUpdatePortalMeetingRsvp,
  getGetPortalMeetingsQueryKey,
} from "@workspace/api-client-react";
import {
  Calendar,
  Loader2,
  Bell,
  CheckCircle2,
  MapPin,
  Clock,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProviderSummary } from "@/components/provider-summary";

export function Communications() {
  const { data: announcements, isLoading: announcementsLoading } =
    useGetPortalAnnouncements();
  const { data: meetings, isLoading: meetingsLoading } = useGetPortalMeetings();

  const markRead = useMarkPortalAnnouncementRead();
  const updateRsvp = useUpdatePortalMeetingRsvp();

  const queryClient = useQueryClient();
  const { toast } = useToast();

  const isLoading = announcementsLoading || meetingsLoading;

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!announcements || !meetings) return (
    <div className="max-w-4xl space-y-8">
      <h1 className="text-3xl font-display">Communications</h1>
      <p role="alert">Some portal communications could not be loaded.</p>
      <ProviderSummary provider="meetings" />
    </div>
  );

  const handleMarkRead = (id: string) => {
    markRead.mutate(
      { announcementId: id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({
            queryKey: getGetPortalAnnouncementsQueryKey(),
          });
          toast({ title: "Marked as read" });
        },
      },
    );
  };

  const handleRsvp = (id: string, status: "attending" | "declined") => {
    updateRsvp.mutate(
      { meetingId: id, data: { status } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({
            queryKey: getGetPortalMeetingsQueryKey(),
          });
          toast({
            title: "RSVP updated",
            description: `You have marked yourself as ${status}.`,
          });
        },
      },
    );
  };

  const unreadAnnouncements = announcements.filter((a) => !a.read);
  const readAnnouncements = announcements.filter((a) => a.read);
  const upcomingMeetings = meetings
    .filter((m) => new Date(m.startsAt) > new Date())
    .sort(
      (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
    );
  const pastMeetings = meetings
    .filter((m) => new Date(m.startsAt) <= new Date())
    .sort(
      (a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime(),
    );

  return (
    <div className="max-w-4xl space-y-10 pb-12">
      <header>
        <h1 className="text-3xl font-display font-medium mb-2">
          Communications
        </h1>
        <p className="text-muted-foreground text-lg">
          Central hub for internal announcements and scheduled briefings.
        </p>
      </header>

      <Tabs defaultValue="announcements" className="w-full">
        <TabsList className="w-full sm:w-auto grid grid-cols-2 mb-8">
          <TabsTrigger
            value="announcements"
            className="flex items-center gap-2"
          >
            <Bell className="w-4 h-4" /> Announcements
            {unreadAnnouncements.length > 0 && (
              <span className="bg-primary text-primary-foreground text-[10px] px-1.5 py-0.5 rounded-full ml-1 font-bold">
                {unreadAnnouncements.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="meetings" className="flex items-center gap-2">
            <Calendar className="w-4 h-4" /> Meetings
          </TabsTrigger>
        </TabsList>

        <TabsContent
          value="announcements"
          className="space-y-8 animate-in fade-in duration-300"
        >
          {unreadAnnouncements.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-lg font-display font-medium flex items-center gap-2 text-foreground">
                <span className="w-2 h-2 rounded-full bg-secondary block"></span>
                Unread Announcements
              </h2>
              {unreadAnnouncements.map((announcement) => (
                <div
                  key={announcement.id}
                  className="bg-card border-l-4 border-l-secondary border-y border-r border-border rounded-r-xl shadow-sm p-6"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-2">
                        <span className="uppercase tracking-wider font-semibold text-xs text-secondary">
                          {announcement.category}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {new Date(
                            announcement.publishedAt,
                          ).toLocaleDateString()}
                        </span>
                      </div>
                      <h3 className="text-xl font-medium mb-3">
                        {announcement.title}
                      </h3>
                      <p className="mb-6 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                        {announcement.body}
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button
                      variant="outline"
                      onClick={() => handleMarkRead(announcement.id)}
                      disabled={markRead.isPending}
                    >
                      <CheckCircle2 className="w-4 h-4 mr-2" /> Mark as Read
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-4">
            <h2 className="text-lg font-display font-medium text-muted-foreground">
              Recent Announcements
            </h2>
            {readAnnouncements.length > 0 ? (
              readAnnouncements.map((announcement) => (
                <div
                  key={announcement.id}
                  className="bg-card border border-border rounded-xl p-6 opacity-75 hover:opacity-100 transition-opacity"
                >
                  <div className="flex items-center gap-3 mb-2">
                    <span className="uppercase tracking-wider font-semibold text-xs text-muted-foreground">
                      {announcement.category}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(announcement.publishedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <h3 className="text-lg font-medium mb-3">
                    {announcement.title}
                  </h3>
                  <p className="line-clamp-2 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                    {announcement.body}
                  </p>
                </div>
              ))
            ) : (
              <div className="border border-dashed rounded-lg p-8 text-center text-muted-foreground bg-muted/10">
                No past announcements found.
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent
          value="meetings"
          className="space-y-8 animate-in fade-in duration-300"
        >
          <ProviderSummary provider="meetings" />
          <div className="space-y-4">
            <h2 className="text-lg font-display font-medium">
              Upcoming Briefings
            </h2>

            {upcomingMeetings.length > 0 ? (
              <div className="grid grid-cols-1 gap-4">
                {upcomingMeetings.map((meeting) => {
                  const startDate = new Date(meeting.startsAt);
                  const endDate = new Date(meeting.endsAt);

                  return (
                    <div
                      key={meeting.id}
                      className="bg-card border border-border rounded-xl p-6 flex flex-col md:flex-row md:items-center gap-6 shadow-sm"
                    >
                      <div className="bg-muted rounded-lg p-4 text-center shrink-0 min-w-24">
                        <div className="text-xs uppercase font-bold text-muted-foreground tracking-widest">
                          {startDate.toLocaleString("default", {
                            month: "short",
                          })}
                        </div>
                        <div className="text-3xl font-display font-medium leading-none my-1">
                          {startDate.getDate()}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {startDate.toLocaleTimeString([], {
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </div>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="uppercase tracking-wider font-semibold text-xs text-muted-foreground">
                            {meeting.category}
                          </span>
                        </div>
                        <h3 className="text-xl font-medium mb-2">
                          {meeting.title}
                        </h3>
                        <p className="text-sm text-muted-foreground mb-4">
                          {meeting.description}
                        </p>

                        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1.5 bg-muted/50 border border-border px-2 py-1 rounded">
                            <Clock className="w-3.5 h-3.5" />
                            {Math.round(
                              (endDate.getTime() - startDate.getTime()) / 60000,
                            )}{" "}
                            minutes
                          </span>
                          <span className="flex items-center gap-1.5 bg-muted/50 border border-border px-2 py-1 rounded">
                            <MapPin className="w-3.5 h-3.5" />
                            {meeting.location}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col gap-2 shrink-0 md:w-32">
                        {meeting.rsvpStatus === "attending" ? (
                          <div className="flex items-center justify-center gap-2 bg-secondary/10 text-secondary border border-secondary/20 py-2 px-3 rounded-md text-sm font-medium">
                            <CheckCircle2 className="w-4 h-4" /> Attending
                          </div>
                        ) : meeting.rsvpStatus === "declined" ? (
                          <div className="flex items-center justify-center gap-2 bg-destructive/10 text-destructive border border-destructive/20 py-2 px-3 rounded-md text-sm font-medium">
                            <XCircle className="w-4 h-4" /> Declined
                          </div>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              className="w-full bg-secondary text-secondary-foreground hover:bg-secondary/90"
                              onClick={() =>
                                handleRsvp(meeting.id, "attending")
                              }
                              disabled={updateRsvp.isPending}
                            >
                              Accept
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full"
                              onClick={() => handleRsvp(meeting.id, "declined")}
                              disabled={updateRsvp.isPending}
                            >
                              Decline
                            </Button>
                          </>
                        )}
                        {meeting.rsvpStatus && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-xs text-muted-foreground mt-1"
                            onClick={() =>
                              handleRsvp(
                                meeting.id,
                                meeting.rsvpStatus === "attending"
                                  ? "declined"
                                  : "attending",
                              )
                            }
                            disabled={updateRsvp.isPending}
                          >
                            Change RSVP
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="border border-dashed rounded-lg p-8 text-center text-muted-foreground bg-muted/10">
                No briefings scheduled for today.
              </div>
            )}
          </div>

          {pastMeetings.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-lg font-display font-medium text-muted-foreground">
                Past Briefings
              </h2>
              <div className="grid grid-cols-1 gap-4 opacity-75">
                {pastMeetings.slice(0, 5).map((meeting) => (
                  <div
                    key={meeting.id}
                    className="bg-card border border-border rounded-xl p-4 flex items-center justify-between gap-4"
                  >
                    <div>
                      <h3 className="font-medium text-sm">{meeting.title}</h3>
                      <p className="text-xs text-muted-foreground">
                        {new Date(meeting.startsAt).toLocaleDateString()} ·{" "}
                        {meeting.location}
                      </p>
                    </div>
                    {meeting.rsvpStatus === "attending" && (
                      <span className="text-xs font-medium text-secondary">
                        Attended
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
