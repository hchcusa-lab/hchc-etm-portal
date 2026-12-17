import { useGetPortalMe } from "@workspace/api-client-react";
import { Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function Compliance() {
  const { data: me, isLoading } = useGetPortalMe();

  if (isLoading) return <div className="p-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;
  if (!me) return null;

  return (
    <div className="max-w-4xl space-y-8">
      <header>
        <h1 className="text-3xl font-display font-medium mb-2">Compliance</h1>
        <p className="text-muted-foreground text-lg">Certifications and compliance record.</p>
      </header>

      <div className="bg-card border rounded-xl shadow-sm overflow-hidden divide-y divide-border">
        {me.complianceRecords.map(c => {
          const isCompliant = c.status === "complete";
          return (
            <div key={c.id} className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className={`mt-1 ${isCompliant ? 'text-secondary' : 'text-destructive'}`}>
                  {isCompliant ? <ShieldCheck className="w-6 h-6" /> : <ShieldAlert className="w-6 h-6" />}
                </div>
                <div>
                  <h3 className="font-medium text-lg mb-1">{c.requirement}</h3>
                  <div className="text-sm text-muted-foreground space-y-1">
                    {c.completedAt && <p>Completed: {new Date(c.completedAt).toLocaleDateString()}</p>}
                    {c.expiresAt && <p>Expires: {new Date(c.expiresAt).toLocaleDateString()}</p>}
                  </div>
                </div>
              </div>
              <div>
                <Badge variant={isCompliant ? "secondary" : "destructive"} className="uppercase tracking-wider">
                  {c.status.replace('_', ' ')}
                </Badge>
              </div>
            </div>
          );
        })}
        {me.complianceRecords.length === 0 && (
          <div className="p-12 text-center text-muted-foreground">
            No compliance records found.
          </div>
        )}
      </div>
    </div>
  );
}