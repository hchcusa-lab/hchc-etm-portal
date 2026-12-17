import type { Integration } from "@workspace/api-client-react";
import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";

interface IntegrationProviderCardProps {
  integration?: Integration;
  fallbackLabel: string;
  description: string;
  actionLabel: string;
  icon: ReactNode;
}

export function IntegrationProviderCard({
  integration,
  fallbackLabel,
  description,
  actionLabel,
  icon,
}: IntegrationProviderCardProps) {
  const connected = integration?.status === "configurable";
  const unavailable = connected && integration?.healthStatus === "unavailable";
  const provider = integration?.provider;

  return (
    <section className="bg-card border rounded-xl p-6 shadow-sm flex flex-col">
      <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center text-primary mb-4">
        {icon}
      </div>
      <div className="flex items-start justify-between gap-3 mb-2">
        <h2 className="text-xl font-medium">{integration?.label || fallbackLabel}</h2>
        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${unavailable ? "text-destructive" : connected ? "text-secondary" : "text-muted-foreground"}`}>
          {connected && !unavailable ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
          {unavailable ? "Temporarily unavailable" : connected ? "Connected" : "Not configured"}
        </span>
      </div>
      <p className="text-muted-foreground text-sm flex-1 mb-6">{description}</p>
      {unavailable && <p className="text-sm text-muted-foreground mb-4" role="status">The provider is not responding. Please try again later.</p>}
      {connected && !unavailable && provider ? (
        <Button variant="outline" className="w-full justify-between" asChild>
          <a href={`/api/portal/integrations/${encodeURIComponent(provider)}/launch`} target="_blank" rel="noreferrer">
            {actionLabel} <ExternalLink className="w-4 h-4" />
          </a>
        </Button>
      ) : (
        <Button variant="outline" className="w-full justify-between" disabled>
          {unavailable ? "Try again later" : "Contact an administrator"} <ExternalLink className="w-4 h-4" />
        </Button>
      )}
    </section>
  );
}