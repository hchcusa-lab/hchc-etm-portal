import {
  getGetAdminOverviewQueryKey,
  getGetPortalMeQueryKey,
  type Integration,
  useGetAdminOverview,
  useUpdateAdminIntegration,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertCircle, CheckCircle2, Loader2, Link as LinkIcon, PowerOff, ShieldCheck } from "lucide-react";

const workspaceProviders = new Set(["current_lms", "moodle", "meetings", "messaging", "payroll", "positions", "cna_buddy"]);

function checkTime(value: string | Date | null) {
  return value ? new Date(value).toLocaleString() : "Never";
}

function IntegrationEditor({ integration }: { integration: Integration }) {
  const queryClient = useQueryClient();
  const [launchUrl, setLaunchUrl] = useState(integration.launchUrl ?? "");
  const [feedback, setFeedback] = useState<string | null>(null);
  const mutation = useUpdateAdminIntegration({
    mutation: {
      onSuccess: async () => {
        setFeedback("Connection settings saved.");
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetAdminOverviewQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getGetPortalMeQueryKey() }),
        ]);
      },
      onError: (error) => setFeedback(error instanceof Error ? error.message : "Unable to save this connection."),
    },
  });

  useEffect(() => {
    setLaunchUrl(integration.launchUrl ?? "");
  }, [integration.launchUrl]);

  const isConnected = integration.status === "configurable" && Boolean(integration.launchUrl);
  const unavailable = isConnected && integration.healthStatus === "unavailable";
  const healthLabel = {
    available: "Responding",
    unavailable: "Unavailable",
    unknown: "Awaiting check",
    stale: "Check overdue",
  }[integration.healthStatus];

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className={`w-10 h-10 rounded flex items-center justify-center shrink-0 ${isConnected ? "bg-secondary/20 text-secondary" : "bg-muted text-muted-foreground"}`}>
            {isConnected ? <LinkIcon className="w-5 h-5" /> : <PowerOff className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="font-medium text-lg">{integration.label}</h3>
            <p className="text-sm text-muted-foreground">{integration.description}</p>
          </div>
        </div>
        <Badge variant={unavailable ? "destructive" : isConnected ? "secondary" : "outline"} className="uppercase tracking-wider">
          {isConnected ? healthLabel : "Disconnected"}
        </Badge>
      </div>

      {isConnected && (
        <div className="space-y-1 text-sm text-muted-foreground" role="status">
          <p>Last checked: {checkTime(integration.healthCheckedAt)}</p>
          <p>Last successful check: {checkTime(integration.healthLastSuccessAt)}</p>
          {unavailable && <p className="text-destructive">The provider is not responding. Member launches are temporarily paused; connection settings are saved.</p>}
          {integration.healthStatus === "stale" && <p>Monitoring results are overdue. Current availability is unknown.</p>}
        </div>
      )}

      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor={`${integration.provider}-url`}>Approved provider base URL</label>
        <Input
          id={`${integration.provider}-url`}
          type="url"
          inputMode="url"
          placeholder="https://provider.example.com"
          value={launchUrl}
          onChange={(event) => setLaunchUrl(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">Use the provider origin only—no path, query parameters, sign-in credentials, or tokens.</p>
      </div>

      {feedback && (
        <Alert variant={mutation.isError ? "destructive" : "default"}>
          {mutation.isError ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          <AlertDescription>{feedback}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap gap-3">
        <Button
          onClick={() => {
            setFeedback(null);
            mutation.mutate({ provider: integration.provider, data: { launchUrl, enabled: true } });
          }}
          disabled={mutation.isPending || !launchUrl.trim()}
        >
          {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <LinkIcon className="w-4 h-4" />}
          Save connection
        </Button>
        {isConnected && (
          <Button
            variant="outline"
            onClick={() => {
              setFeedback(null);
              mutation.mutate({ provider: integration.provider, data: { launchUrl: null, enabled: false } });
            }}
            disabled={mutation.isPending}
          >
            Disconnect
          </Button>
        )}
      </div>
    </div>
  );
}

export function AdminIntegrations() {
  const { data: overview, isLoading, isError } = useGetAdminOverview({ query: {
    queryKey: getGetAdminOverviewQueryKey(),
    refetchInterval: 60_000,
  } });

  if (isLoading) return <div className="p-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;
  if (!overview) return <Alert variant="destructive"><AlertDescription>Unable to load integration status. Please try again.</AlertDescription></Alert>;

  return (
    <div className="max-w-4xl space-y-8">
      <header>
        <h1 className="text-3xl font-display font-medium mb-2">Integrations</h1>
        <p className="text-muted-foreground text-lg">Connect approved ETM workspaces without storing provider credentials.</p>
      </header>

      <Alert>
        <ShieldCheck className="w-4 h-4" />
        <AlertDescription>
          Enter only the provider&apos;s secure sign-in or workspace URL. API keys, passwords, payroll banking credentials, and tokens are rejected and are never stored here.
        </AlertDescription>
      </Alert>
      {isError && <Alert variant="destructive"><AlertDescription>Status could not be refreshed. The checks below may be out of date.</AlertDescription></Alert>}
      <p className="text-sm text-muted-foreground">
        Connected provider origins are checked every 15 minutes while the server is running. New connections are checked within one minute.
        Checks confirm only that the origin responds, not sign-in or API access. Redirects are never followed.
      </p>

      <div className="bg-card border rounded-xl shadow-sm overflow-hidden divide-y divide-border">
        {overview.integrations.filter((integration) => workspaceProviders.has(integration.provider)).map((integration) => (
          <IntegrationEditor key={integration.provider} integration={integration} />
        ))}
        {overview.integrations.length === 0 && (
          <div className="p-12 text-center text-muted-foreground">
            No external integrations registered.
          </div>
        )}
      </div>
    </div>
  );
}