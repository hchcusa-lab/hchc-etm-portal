import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  getGetAdminAppUpdatesQueryKey,
  getGetPortalUpdatesQueryKey,
  useGetAdminAppUpdates,
  usePublishAdminAppUpdate,
} from "@workspace/api-client-react";
import { ArrowLeft, ArrowUpRight, BellRing, Check, CircleAlert, Clock3, Mail, Megaphone, Send, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useForm } from "react-hook-form";

const updateSchema = z.object({
  title: z.string().trim().min(3, "Use at least 3 characters.").max(100, "Keep the title under 100 characters."),
  summary: z.string().trim().min(10, "Add a little more context (at least 10 characters).").max(500, "Keep the summary under 500 characters."),
  details: z.string().max(5000, "Details must be 5,000 characters or fewer."),
  link: z.string().trim().refine((value) => value === "" || (/^\/(?!\/)[A-Za-z0-9/_-]*(\?[A-Za-z0-9_=&%-]*)?$/.test(value)), "Enter an internal portal path beginning with /, or leave blank."),
  deploymentId: z.string().trim().min(1, "Add a deployment identifier.").max(100, "Keep the deployment identifier under 100 characters."),
  sendEmail: z.boolean(),
  confirmedNoPatientHealthInformation: z.boolean().refine((value) => value, "Confirm that the announcement contains no patient health information."),
});

type UpdateFormValues = z.infer<typeof updateSchema>;

const initialValues: UpdateFormValues = {
  title: "CPR Instructor Class sign-up is open",
  summary: "You can now RSVP for the 2027 CPR Instructor classes in New Mexico, Colorado, New York and California right from your dashboard. The class is free when you RSVP by the date on each session.",
  details: "",
  link: "/workspace/training",
  deploymentId: import.meta.env.VITE_APP_BUILD_ID,
  sendEmail: true,
  confirmedNoPatientHealthInformation: false,
};

function displayDate(date: string) {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export function AdminUpdates() {
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState(false);
  const [publishedNote, setPublishedNote] = useState("");
  const deploymentId = import.meta.env.VITE_APP_BUILD_ID;
  const adminUpdatesQuery = { deploymentId };
  const { data, isLoading, isError, refetch } = useGetAdminAppUpdates(adminUpdatesQuery, {
    query: { queryKey: getGetAdminAppUpdatesQueryKey(adminUpdatesQuery), refetchInterval: 15_000 },
  });
  const publishUpdate = usePublishAdminAppUpdate();
  const form = useForm<UpdateFormValues>({
    resolver: zodResolver(updateSchema),
    defaultValues: initialValues,
    mode: "onSubmit",
  });
  const values = form.watch();

  const continueToPreview = form.handleSubmit(() => {
    setPublishedNote("");
    setPreview(true);
  });

  const publish = () => {
    const current = form.getValues();
    const payload = {
      title: current.title.trim(),
      summary: current.summary.trim(),
      details: current.details.trim() || null,
      link: current.link.trim() || null,
      deploymentId,
      sendEmail: current.sendEmail,
      confirmedNoPatientHealthInformation: current.confirmedNoPatientHealthInformation,
    };
    publishUpdate.mutate({ data: payload }, {
      onSuccess: async (result) => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetAdminAppUpdatesQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getGetPortalUpdatesQueryKey() }),
        ]);
        setPreview(false);
        setPublishedNote(result.emailBatch
          ? `Update published. Email queued for ${result.emailBatch.recipientCount} members; delivery is recorded here as it completes.`
          : "Update published to the member workspace.");
        form.reset(initialValues);
      },
    });
  };

  return (
    <div className="space-y-8 pb-12" data-testid="page-admin-updates">
      <header className="space-y-4">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-secondary">HCHC Inc. · Administration</p>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-4xl sm:text-5xl font-display text-foreground">What’s new</h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">Publish clear release notes for members. Preview every update before it reaches the workspace.</p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-sm text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-secondary" aria-hidden="true" />
            Administrator publishing
          </div>
        </div>
      </header>

      <div className="rounded-xl border border-accent-border bg-accent/50 px-4 py-3 text-sm text-accent-foreground" role="note" data-testid="notice-no-health-information">
        Do not include patient health information or identifying patient details in an update. Email includes the title and summary only.
      </div>

      {publishedNote && (
        <div role="status" data-testid="status-update-published" className="flex items-start gap-3 rounded-xl border border-secondary/30 bg-secondary/10 p-4 text-sm text-foreground">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
          <p>{publishedNote}</p>
        </div>
      )}

      {data?.deploymentReminder && (
        <aside className="flex gap-3 rounded-xl border border-accent-border bg-accent/70 p-4 text-sm text-accent-foreground" data-testid="notice-deployment-reminder">
          <BellRing className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>This version has not been announced yet. Publish an update after each deployment to notify ETMs and document what changed.</p>
        </aside>
      )}

      <section className="grid gap-8 xl:grid-cols-[minmax(0,1.1fr)_minmax(360px,.9fr)]">
        <div className="rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-5 sm:px-7">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-secondary">
                <Megaphone className="h-4 w-4" aria-hidden="true" /> Member announcement
              </div>
              <h2 className="text-2xl font-display">Compose an update</h2>
              <p className="mt-1 text-sm text-muted-foreground">A short summary keeps changes easy to scan.</p>
            </div>
            <span className="hidden rounded-lg bg-muted px-2.5 py-1 font-mono text-xs text-muted-foreground sm:inline-flex">STEP {preview ? "02" : "01"} / 02</span>
          </div>

          {!preview ? (
            <Form {...form}>
              <form onSubmit={continueToPreview} className="space-y-5 p-5 sm:p-7" noValidate>
                <FormField control={form.control} name="title" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Title</FormLabel>
                    <FormControl><Input data-testid="input-update-title" maxLength={100} placeholder="A clear, specific change" {...field} /></FormControl>
                    <FormDescription>{values.title.length}/100 characters</FormDescription>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="summary" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Summary</FormLabel>
                    <FormControl><Textarea data-testid="input-update-summary" maxLength={500} rows={3} placeholder="What changed, and what should members know?" {...field} /></FormControl>
                    <FormDescription>{values.summary.length}/500 characters</FormDescription>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="details" render={({ field }) => (
                  <FormItem>
                    <FormLabel>More detail <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
                    <FormControl><Textarea data-testid="input-update-details" maxLength={5000} rows={4} placeholder="Add context for members who want the full picture." {...field} /></FormControl>
                    <FormDescription>Plain text only. Line breaks are preserved.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )} />
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField control={form.control} name="link" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Portal link <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
                      <FormControl><Input data-testid="input-update-link" placeholder="/workspace/training" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <div className="space-y-2">
                    <FormLabel>Deployment</FormLabel>
                    <p className="rounded-md border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground" data-testid="text-current-deployment">{deploymentId}</p>
                    <FormDescription>Set automatically for this application build.</FormDescription>
                  </div>
                </div>
                <FormField control={form.control} name="sendEmail" render={({ field }) => (
                  <FormItem className="flex items-start gap-3 rounded-xl border border-border bg-muted/50 p-4">
                    <FormControl><Checkbox data-testid="checkbox-update-email" checked={field.value} onCheckedChange={field.onChange} aria-label="Email this update to members" /></FormControl>
                    <div className="space-y-1">
                      <FormLabel className="cursor-pointer">Send email to all ETMs</FormLabel>
                      <FormDescription>Sent individually to active ETMs who have not unsubscribed. Delivery is logged below.</FormDescription>
                    </div>
                  </FormItem>
                )} />
                <FormField control={form.control} name="confirmedNoPatientHealthInformation" render={({ field }) => (
                  <FormItem className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-4">
                    <FormControl><Checkbox data-testid="checkbox-no-patient-health-information" checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} aria-label="Confirm no patient health information is included" /></FormControl>
                    <div className="space-y-1">
                      <FormLabel className="cursor-pointer">I confirm this update contains no patient health information or identifying patient details.</FormLabel>
                      <FormDescription>This is required before the preview and publish steps.</FormDescription>
                      <FormMessage />
                    </div>
                  </FormItem>
                )} />
                {publishUpdate.isError && (
                  <p role="alert" data-testid="status-publish-error" className="flex gap-2 text-sm text-destructive">
                    <CircleAlert className="h-4 w-4 shrink-0" aria-hidden="true" /> The update could not be published. Your draft is still here; please try again.
                  </p>
                )}
                <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
                  <Button type="button" variant="ghost" onClick={() => form.reset(initialValues)} data-testid="button-reset-update">Reset to sample</Button>
                  <Button type="submit" className="gap-2" data-testid="button-preview-update">Review announcement <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Button>
                </div>
              </form>
            </Form>
          ) : (
            <div className="space-y-5 p-5 sm:p-7" data-testid="panel-update-preview">
              <div className="rounded-xl border border-border bg-background p-5 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-secondary">
                  <span className="rounded-full bg-secondary/10 px-2.5 py-1">What’s new</span>
                  <span>Member workspace preview</span>
                </div>
                <h3 className="text-3xl font-display leading-tight" data-testid="preview-update-title">{values.title || "Untitled update"}</h3>
                <p className="mt-3 text-base leading-relaxed text-foreground/85" data-testid="preview-update-summary">{values.summary}</p>
                {values.details && <p className="mt-4 whitespace-pre-wrap border-t border-border pt-4 text-sm leading-7 text-muted-foreground" data-testid="preview-update-details">{values.details}</p>}
                {values.link && <p className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-secondary"><ArrowUpRight className="h-4 w-4" aria-hidden="true" /> {values.link}</p>}
                <p className="mt-5 border-t border-border pt-4 font-mono text-xs text-muted-foreground">Release reference · {values.deploymentId}</p>
              </div>
              <div className="flex items-start gap-3 rounded-lg bg-muted/70 p-4 text-sm">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
                <p>{values.sendEmail ? "An email will be sent to members after publishing." : "This will appear in the member workspace. No email will be sent."}</p>
              </div>
              {publishUpdate.isError && <p role="alert" className="text-sm text-destructive">Publishing did not complete. Review the announcement and try again.</p>}
              <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-between">
                <Button type="button" variant="outline" onClick={() => setPreview(false)} disabled={publishUpdate.isPending} className="gap-2" data-testid="button-edit-preview"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to editing</Button>
                <Button type="button" onClick={publish} disabled={publishUpdate.isPending} className="gap-2" data-testid="button-confirm-publish">
                  {publishUpdate.isPending ? "Publishing…" : "Publish update"} <Send className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </div>

        <section aria-labelledby="history-heading" className="min-w-0">
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-secondary">Record</p>
              <h2 id="history-heading" className="text-2xl font-display">Publishing history</h2>
            </div>
            <span className="text-sm text-muted-foreground">{data?.updates.length ?? 0} updates</span>
          </div>
          {isLoading ? (
            <div className="space-y-3" aria-label="Loading publishing history" data-testid="skeleton-update-history">
              {[0, 1, 2].map((item) => <div key={item} className="h-28 animate-pulse rounded-xl border border-border bg-muted/60" />)}
            </div>
          ) : isError ? (
            <div role="alert" className="rounded-xl border border-destructive/30 bg-card p-6 text-sm">
              <p className="font-medium">History is temporarily unavailable.</p>
              <Button variant="outline" className="mt-4" onClick={() => void refetch()} data-testid="button-retry-update-history">Try again</Button>
            </div>
          ) : !data?.updates.length ? (
            <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center" data-testid="empty-update-history">
              <Clock3 className="mx-auto h-7 w-7 text-muted-foreground" aria-hidden="true" />
              <h3 className="mt-3 text-xl font-display">A clear record starts here</h3>
              <p className="mt-1 text-sm text-muted-foreground">Published updates and email delivery will appear in this space.</p>
            </div>
          ) : (
            <ol className="space-y-3" data-testid="list-update-history">
              {data.updates.map((update) => (
                <li key={update.id} className="rounded-xl border border-border bg-card p-4 shadow-sm" data-testid={`card-admin-update-${update.id}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium leading-snug">{update.title}</p>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{update.summary}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">{update.read ? "Seen" : "New"}</span>
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">{displayDate(update.publishedAt)} · {update.publishedByName || "HCHC administrator"}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs">
                    <span className="font-mono text-muted-foreground">Release · {update.deploymentId}</span>
                    {update.emailBatch ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary/10 px-2.5 py-1 font-medium text-foreground" data-testid={`email-batch-${update.id}`}>
                        <Mail className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                        {update.emailBatch.status === "completed" ? `${update.emailBatch.sentCount}/${update.emailBatch.recipientCount} sent` : `Sending · ${update.emailBatch.sentCount}/${update.emailBatch.recipientCount}`}
                        {update.emailBatch.failedCount > 0 && ` · ${update.emailBatch.failedCount} failed`}
                        {update.emailBatch.skippedCount > 0 && ` · ${update.emailBatch.skippedCount} skipped`}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">No email batch</span>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </section>
    </div>
  );
}
