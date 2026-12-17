import { useState } from "react";
import {
  useGetPortalOpportunities,
  useUpdatePortalOpportunityApplication,
  getGetPortalOpportunitiesQueryKey,
} from "@workspace/api-client-react";
import {
  Briefcase,
  Loader2,
  MapPin,
  Building,
  Calendar,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

export function Opportunities() {
  const { data: opportunities, isLoading } = useGetPortalOpportunities();
  const updateApplication = useUpdatePortalOpportunityApplication();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [selectedOpportunity, setSelectedOpportunity] = useState<string | null>(
    null,
  );
  const [note, setNote] = useState("");

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!opportunities) return null;

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOpportunity) return;

    updateApplication.mutate(
      {
        opportunityId: selectedOpportunity,
        data: { status: "applied", note },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({
            queryKey: getGetPortalOpportunitiesQueryKey(),
          });
          toast({
            title: "Interest Submitted",
            description: "Your expression of interest has been logged.",
          });
          setSelectedOpportunity(null);
          setNote("");
        },
        onError: () => {
          toast({ title: "Submission failed", variant: "destructive" });
        },
      },
    );
  };

  const handleWithdraw = (opportunityId: string) => {
    updateApplication.mutate(
      {
        opportunityId,
        data: { status: "withdrawn" },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({
            queryKey: getGetPortalOpportunitiesQueryKey(),
          });
          toast({ title: "Interest Withdrawn" });
        },
        onError: () => {
          toast({ title: "Action failed", variant: "destructive" });
        },
      },
    );
  };

  const openOpportunities = opportunities.filter((o) => o.status === "open");

  return (
    <div className="max-w-5xl space-y-10 pb-12">
      <header>
        <h1 className="text-3xl font-display font-medium mb-2">
          Internal Opportunities
        </h1>
        <p className="text-muted-foreground text-lg">
          Browse and express interest in internal mobility options.
        </p>
      </header>

      {openOpportunities.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {openOpportunities.map((opportunity) => {
            const hasApplied = opportunity.applicationStatus === "applied";

            return (
              <div
                key={opportunity.id}
                className="bg-card border border-border rounded-xl p-6 shadow-sm flex flex-col h-full"
              >
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div className="flex-1 min-w-0">
                    <h3 className="text-xl font-medium mb-1">
                      {opportunity.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5 font-medium text-foreground bg-muted px-2 py-0.5 rounded">
                        <Building className="w-3.5 h-3.5" />{" "}
                        {opportunity.department}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5" />{" "}
                        {opportunity.location}
                      </span>
                      {opportunity.closesAt && (
                        <span className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" /> Closes{" "}
                          {new Date(opportunity.closesAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-sm text-muted-foreground mb-6 flex-1 whitespace-pre-wrap">
                  {opportunity.description}
                </p>

                <div className="border-t border-border pt-4 mt-auto">
                  {hasApplied ? (
                    <div className="flex items-center justify-between gap-4 bg-secondary/5 rounded-lg p-4 border border-secondary/10">
                      <div>
                        <span className="flex items-center gap-2 text-sm font-medium text-secondary mb-1">
                          <CheckCircle2 className="w-4 h-4" /> Interest
                          Submitted
                        </span>
                        {opportunity.applicationNote && (
                          <p className="text-xs text-muted-foreground line-clamp-1 italic">
                            "{opportunity.applicationNote}"
                          </p>
                        )}
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleWithdraw(opportunity.id)}
                        disabled={updateApplication.isPending}
                      >
                        Withdraw
                      </Button>
                    </div>
                  ) : (
                    <Button
                      className="w-full"
                      onClick={() => setSelectedOpportunity(opportunity.id)}
                    >
                      Express Interest
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl p-12 text-center text-muted-foreground shadow-sm max-w-2xl">
          <Briefcase className="w-12 h-12 mx-auto mb-4 opacity-20" />
          <h3 className="text-lg font-medium text-foreground mb-1">
            No open positions
          </h3>
          <p>
            There are no internal opportunities available at this time. Check
            back later.
          </p>
        </div>
      )}

      <Dialog
        open={!!selectedOpportunity}
        onOpenChange={(open) => !open && setSelectedOpportunity(null)}
      >
        <DialogContent className="sm:max-w-[425px]">
          <form onSubmit={handleApply}>
            <DialogHeader>
              <DialogTitle>Express Interest</DialogTitle>
              <DialogDescription>
                Submit an expression of interest for this position. This is
                internal and confidential.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="note">Optional Note</Label>
                <Textarea
                  id="note"
                  placeholder="Briefly describe why you're interested or your relevant experience..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="min-h-[100px]"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSelectedOpportunity(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={updateApplication.isPending}>
                {updateApplication.isPending
                  ? "Submitting..."
                  : "Submit Interest"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
