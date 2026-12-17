import { useState } from "react";
import {
  getGetAdminOverviewQueryKey,
  useCreateAdminInvitation,
  useGetAdminOverview,
  useUpdateAdminIntake,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Clock3, Copy, Loader2, MailCheck, MailWarning, RotateCcw, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function formatAnswer(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not provided";
  if (Array.isArray(value)) return value.map(formatAnswer).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function formatLabel(value: string): string {
  return value.replace(/[_-]+/g, " ").replace(/\b\w/g, character => character.toUpperCase());
}

export function AdminIntakes() {
  const { data: overview, isLoading } = useGetAdminOverview({
    query: { queryKey: getGetAdminOverviewQueryKey(), staleTime: 15_000, refetchOnMount: "always" },
  });
  const updateIntake = useUpdateAdminIntake();
  const createInvite = useCreateAdminInvitation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "etm">("etm");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitationLink, setInvitationLink] = useState("");

  if (isLoading) return <div className="p-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;
  if (!overview) return null;

  const handleUpdate = (id: string, status: "reviewing" | "approved" | "rejected") => {
    updateIntake.mutate({ id, data: { status } }, {
      onSuccess: (intake) => {
        if (status === "approved" && intake.invitation?.status === "sent") {
          toast({ title: "Intake approved", description: "Resend accepted the portal invitation for delivery." });
        } else if (status === "approved" && intake.invitation?.status === "failed") {
          toast({
            title: "Approved, but delivery failed",
            description: `The invitation is recorded. Retry after resolving ${intake.invitation.failureCode ?? "the provider error"}.`,
            variant: "destructive",
          });
        } else {
          toast({ title: `Intake ${status}` });
        }
        queryClient.invalidateQueries({ queryKey: getGetAdminOverviewQueryKey() });
      },
      onError: () => toast({ title: "Update failed", variant: "destructive" }),
    });
  };

  const handleInvite = (event: React.FormEvent) => {
    event.preventDefault();
    createInvite.mutate({ data: { email: inviteEmail, role: inviteRole } }, {
      onSuccess: (result) => {
        const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
        const path = `${basePath}/#invite=${encodeURIComponent(result.invitationToken)}`;
        setInvitationLink(new URL(path, window.location.origin).toString());
        toast(result.deliveryStatus === "sent" ? {
          title: "Invitation sent",
          description: "Resend accepted the portal invitation for delivery.",
        } : {
          title: "Invitation created, delivery failed",
          description: `Use the secure fallback link after resolving ${result.failureCode ?? "the provider error"}.`,
          variant: "destructive",
        });
        setInviteEmail("");
        queryClient.invalidateQueries({ queryKey: getGetAdminOverviewQueryKey() });
      },
      onError: () => toast({ title: "Failed to create invitation", variant: "destructive" }),
    });
  };

  return (
    <div className="max-w-5xl space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-medium mb-2">Intakes & Invitations</h1>
          <p className="text-muted-foreground text-lg">Review normalized submissions and invitation delivery.</p>
        </div>

        <Dialog open={inviteOpen} onOpenChange={(open) => {
          setInviteOpen(open);
          if (!open) setInvitationLink("");
        }}>
          <DialogTrigger asChild><Button>Create Invitation</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Invite New Member</DialogTitle></DialogHeader>
            {invitationLink ? (
              <div className="space-y-4 pt-4">
                <p className="text-sm text-muted-foreground">
                  Delivery was attempted automatically. This expiring link is available as a secure fallback.
                </p>
                <div className="flex gap-2">
                  <Input value={invitationLink} readOnly aria-label="Invitation link" />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={async () => {
                      await navigator.clipboard.writeText(invitationLink);
                      toast({ title: "Invitation link copied" });
                    }}
                  >
                    <Copy />
                    <span className="sr-only">Copy invitation link</span>
                  </Button>
                </div>
                <div className="flex justify-end">
                  <Button type="button" onClick={() => setInviteOpen(false)}>Done</Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleInvite} className="space-y-4 pt-4">
                <div className="space-y-2">
                  <Label>Email Address</Label>
                  <Input type="email" value={inviteEmail} onChange={event => setInviteEmail(event.target.value)} required />
                </div>
                <div className="space-y-2">
                  <Label>Role</Label>
                  <Select value={inviteRole} onValueChange={(value: "admin" | "etm") => setInviteRole(value)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="etm">Executive Team Member (ETM)</SelectItem>
                      <SelectItem value="admin">Administrator</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex justify-end gap-2 pt-4">
                  <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={createInvite.isPending}>
                    {createInvite.isPending && <Loader2 className="animate-spin" />}
                    Send Invite
                  </Button>
                </div>
              </form>
            )}
          </DialogContent>
        </Dialog>
      </header>

      <div className="space-y-4">
        {overview.intakes.map(intake => (
          <section key={intake.id} className="bg-card border rounded-xl shadow-sm overflow-hidden">
            <div className="p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-5 border-b">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <h3 className="font-medium text-lg break-all">{intake.applicantEmail}</h3>
                  <Badge variant={intake.status === "submitted" ? "default" : "secondary"}>{intake.status}</Badge>
                  <Badge variant="outline">{formatLabel(intake.formType)}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  Submitted {intake.createdAt ? new Date(intake.createdAt).toLocaleString() : "at an unknown time"}
                  <span className="mx-2">•</span>
                  <span className="font-mono text-xs">{intake.id}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {intake.status === "submitted" && (
                  <Button size="sm" variant="outline" onClick={() => handleUpdate(intake.id, "reviewing")} disabled={updateIntake.isPending}>
                    <Clock3 /> Start review
                  </Button>
                )}
                {(intake.status === "submitted" || intake.status === "reviewing") && (
                  <>
                    <Button size="sm" variant="outline" className="text-destructive" onClick={() => handleUpdate(intake.id, "rejected")} disabled={updateIntake.isPending}>
                      <X /> Reject
                    </Button>
                    <Button size="sm" onClick={() => handleUpdate(intake.id, "approved")} disabled={updateIntake.isPending}>
                      <Check /> Approve & send
                    </Button>
                  </>
                )}
                {intake.status === "approved" && !["sent", "delivered"].includes(intake.invitation?.status ?? "") && (
                  <Button size="sm" variant="outline" onClick={() => handleUpdate(intake.id, "approved")} disabled={updateIntake.isPending}>
                    <RotateCcw /> Retry delivery
                  </Button>
                )}
              </div>
            </div>

            <div className="p-6 grid lg:grid-cols-[minmax(0,1fr)_280px] gap-6">
              <div>
                <h4 className="text-sm font-medium mb-3">Submitted answers</h4>
                <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-4">
                  {Object.entries(intake.reviewData).map(([key, value]) => (
                    <div key={key} className="min-w-0">
                      <dt className="text-xs uppercase tracking-wide text-muted-foreground mb-1">{formatLabel(key)}</dt>
                      <dd className={`text-sm break-words ${value === "[redacted]" ? "font-medium text-muted-foreground" : ""}`}>
                        {formatAnswer(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
                {Object.keys(intake.reviewData).length === 0 && (
                  <p className="text-sm text-muted-foreground">No reviewable answers were submitted.</p>
                )}
              </div>

              <div>
                <h4 className="text-sm font-medium mb-3">Portal invitation</h4>
                {!intake.invitation ? (
                  <p className="text-sm text-muted-foreground">No invitation has been created.</p>
                ) : intake.invitation.status === "delivered" ? (
                  <Alert>
                    <MailCheck />
                    <AlertTitle>Delivered by {formatLabel(intake.invitation.provider)}</AlertTitle>
                    <AlertDescription>
                      {intake.invitation.deliveredAt ? new Date(intake.invitation.deliveredAt).toLocaleString() : "Delivery confirmed"}
                      {intake.invitation.expiresAt ? ` · Expires ${new Date(intake.invitation.expiresAt).toLocaleString()}` : ""}
                    </AlertDescription>
                  </Alert>
                ) : intake.invitation.status === "sent" ? (
                  <Alert>
                    <MailCheck />
                    <AlertTitle>Accepted by {formatLabel(intake.invitation.provider)}</AlertTitle>
                    <AlertDescription>
                      {intake.invitation.sentAt ? new Date(intake.invitation.sentAt).toLocaleString() : "Accepted for delivery"}
                      {intake.invitation.expiresAt ? ` · Expires ${new Date(intake.invitation.expiresAt).toLocaleString()}` : ""}
                    </AlertDescription>
                  </Alert>
                ) : ["failed", "bounced", "suppressed"].includes(intake.invitation.status) ? (
                  <Alert variant="destructive">
                    <MailWarning />
                    <AlertTitle>{intake.invitation.status === "bounced" ? "Email bounced" : intake.invitation.status === "suppressed" ? "Email suppressed" : "Delivery failed"}</AlertTitle>
                    <AlertDescription>
                      {intake.invitation.failureMessage ?? "The provider did not accept this invitation."}
                      {intake.invitation.failureCode ? ` (${intake.invitation.failureCode})` : ""}
                    </AlertDescription>
                  </Alert>
                ) : (
                  <p className="text-sm text-muted-foreground">Delivery is pending.</p>
                )}
              </div>
            </div>
          </section>
        ))}
        {overview.intakes.length === 0 && (
          <div className="bg-card border rounded-xl p-12 text-center text-muted-foreground">
            No pending intakes to review.
          </div>
        )}
      </div>
    </div>
  );
}