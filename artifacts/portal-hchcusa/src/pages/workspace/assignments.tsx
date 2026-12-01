import { useGetPortalMe, useUpdatePortalAssignment } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Loader2, CheckCircle2, Circle, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function Assignments() {
  const { data: me, isLoading } = useGetPortalMe();
  const updateAssignment = useUpdatePortalAssignment();
  const { toast } = useToast();

  if (isLoading) return <div className="p-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;
  if (!me) return null;

  const handleUpdateStatus = (id: string, status: "assigned" | "in_progress" | "completed") => {
    updateAssignment.mutate({ id, data: { status } }, {
      onSuccess: () => {
        toast({ title: "Status updated" });
      },
      onError: () => {
        toast({ title: "Failed to update", variant: "destructive" });
      }
    });
  };

  const getStatusBadge = (status: string) => {
    switch(status) {
      case "completed": return <Badge variant="secondary" className="bg-secondary/20 text-secondary-foreground">Completed</Badge>;
      case "in_progress": return <Badge variant="default">In Progress</Badge>;
      default: return <Badge variant="outline">Assigned</Badge>;
    }
  };

  return (
    <div className="max-w-4xl space-y-8">
      <header>
        <h1 className="text-3xl font-display font-medium mb-2">Assignments</h1>
        <p className="text-muted-foreground text-lg">Active and completed executive tasking.</p>
      </header>

      <div className="bg-card border rounded-xl shadow-sm overflow-hidden divide-y divide-border">
        {me.assignments.map(a => (
          <div key={a.id} className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <h3 className="font-medium text-lg">{a.title}</h3>
                {getStatusBadge(a.status)}
              </div>
              {a.dueAt && (
                <div className="flex items-center gap-1 text-sm text-muted-foreground">
                  <Clock className="w-4 h-4" />
                  Due: {new Date(a.dueAt).toLocaleDateString()}
                </div>
              )}
            </div>
            <div className="flex gap-2">
              {a.status !== 'in_progress' && a.status !== 'completed' && (
                <Button size="sm" variant="outline" onClick={() => handleUpdateStatus(a.id, 'in_progress')}>
                  Start
                </Button>
              )}
              {a.status !== 'completed' && (
                <Button size="sm" onClick={() => handleUpdateStatus(a.id, 'completed')}>
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                  Complete
                </Button>
              )}
              {a.status === 'completed' && (
                <Button size="sm" variant="ghost" disabled>
                  <CheckCircle2 className="w-4 h-4 mr-2 text-secondary" />
                  Done
                </Button>
              )}
            </div>
          </div>
        ))}
        {me.assignments.length === 0 && (
          <div className="p-12 text-center text-muted-foreground">
            No assignments currently active.
          </div>
        )}
      </div>
    </div>
  );
}