import { useGetPortalMe } from "@workspace/api-client-react";
import {
  Wallet,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  CalendarDays,
  FileText,
  LifeBuoy,
  ShieldAlert,
  ArrowRight,
} from "lucide-react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Pay() {
  const { data: me, isLoading } = useGetPortalMe();

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!me) return null;

  const isConfigured = me.paySummary.status === "available";

  // Generate some realistic-looking but static calendar dates based on current month
  const today = new Date();
  const currentMonth = today.toLocaleString("default", { month: "long" });
  const nextMonthDate = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  const nextMonth = nextMonthDate.toLocaleString("default", { month: "long" });

  return (
    <div className="max-w-5xl space-y-10 pb-12">
      <header>
        <h1 className="text-3xl font-display font-medium mb-2">
          Compensation & Pay
        </h1>
        <p className="text-muted-foreground text-lg">
          Secure payroll access, compensation schedules, and financial
          resources.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
            <div className="p-6 md:p-8 flex items-start gap-6 border-b border-border bg-muted/10">
              <div
                className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${isConfigured ? "bg-secondary/20 text-secondary" : "bg-muted text-muted-foreground"}`}
              >
                <Wallet className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <h2 className="text-xl font-medium mb-2">
                  Payroll Integration
                </h2>
                <div className="flex items-center gap-2 text-sm">
                  {isConfigured ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-secondary" />
                      <span className="text-foreground">
                        Connected & Active via{" "}
                        {me.paySummary.provider || "Standard Provider"}
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-4 h-4 text-destructive" />
                      <span className="text-muted-foreground">
                        {me.paySummary.status === "unavailable" ? "Temporarily unavailable" : "Action Required"}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {isConfigured && (
                <Button className="hidden md:flex shrink-0" asChild>
                  <a
                    href="/api/portal/integrations/payroll/launch"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Access Portal <ExternalLink className="w-4 h-4 ml-2" />
                  </a>
                </Button>
              )}
            </div>

            <div className="p-6 md:p-8">
              <div className="max-w-prose">
                <h3 className="font-medium text-lg mb-3">System Status</h3>
                <p className="text-muted-foreground leading-relaxed mb-6">
                  {me.paySummary.message}
                </p>

                {isConfigured && (
                  <Button className="w-full sm:w-auto md:hidden mb-6" asChild>
                    <a
                      href="/api/portal/integrations/payroll/launch"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Access Portal <ExternalLink className="w-4 h-4 ml-2" />
                    </a>
                  </Button>
                )}

                <div className="bg-muted/50 rounded-lg p-5 border border-dashed border-border flex gap-4">
                  <ShieldAlert className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
                  <div className="text-sm text-muted-foreground space-y-2">
                    <p className="font-medium text-foreground">
                      Strict Privacy Boundary
                    </p>
                    <p>
                      The HCHC Executive Portal operates with zero-knowledge of
                      your financial data. We do not store banking credentials,
                      tax forms, pay stubs, or transaction histories. All
                      financial data remains encrypted within the isolated
                      payroll provider.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-card border border-border rounded-xl shadow-sm p-6 md:p-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded bg-muted flex items-center justify-center text-muted-foreground">
                <LifeBuoy className="w-5 h-5" />
              </div>
              <h2 className="text-xl font-medium">Escalation & Support</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <h4 className="font-medium text-sm text-muted-foreground uppercase tracking-wider">
                  Payroll Inquiries
                </h4>
                <p className="text-sm text-foreground">
                  For missing payments, tax document requests, or direct deposit
                  changes.
                </p>
                <Button
                  variant="link"
                  className="px-0 h-auto font-medium text-secondary"
                  asChild
                >
                  <a href="mailto:payroll@hchcusa.com">
                    payroll@hchcusa.com <ArrowRight className="w-3 h-3 ml-1" />
                  </a>
                </Button>
              </div>

              <div className="space-y-3">
                <h4 className="font-medium text-sm text-muted-foreground uppercase tracking-wider">
                  Executive Comp
                </h4>
                <p className="text-sm text-foreground">
                  For equity, bonus structures, and executive benefits queries.
                </p>
                <Button
                  variant="link"
                  className="px-0 h-auto font-medium text-secondary"
                  asChild
                >
                  <a href="mailto:exec-comp@hchcusa.com">
                    exec-comp@hchcusa.com{" "}
                    <ArrowRight className="w-3 h-3 ml-1" />
                  </a>
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-card border border-border rounded-xl shadow-sm p-6">
            <div className="flex items-center gap-3 mb-6 border-b border-border pb-4">
              <CalendarDays className="w-5 h-5 text-muted-foreground" />
              <h2 className="font-medium">HCHC Pay Calendar</h2>
            </div>

            <div className="space-y-6 relative before:absolute before:inset-y-2 before:left-2.5 before:w-px before:bg-border">
              <div className="relative pl-8">
                <div className="absolute w-5 h-5 rounded-full bg-background border-2 border-primary left-0 flex items-center justify-center z-10 top-0">
                  <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                </div>
                <p className="font-medium text-sm text-foreground">
                  {currentMonth} 15
                </p>
                <p className="text-xs text-muted-foreground">
                  Mid-month disbursement
                </p>
              </div>

              <div className="relative pl-8">
                <div className="absolute w-5 h-5 rounded-full bg-background border-2 border-border left-0 z-10 top-0"></div>
                <p className="font-medium text-sm text-foreground">
                  {currentMonth} 30
                </p>
                <p className="text-xs text-muted-foreground">
                  End-month disbursement
                </p>
              </div>

              <div className="relative pl-8">
                <div className="absolute w-5 h-5 rounded-full bg-background border-2 border-border left-0 z-10 top-0"></div>
                <p className="font-medium text-sm text-foreground">
                  {nextMonth} 15
                </p>
                <p className="text-xs text-muted-foreground">
                  Mid-month disbursement
                </p>
              </div>
            </div>
          </div>

          <div className="bg-card border border-border rounded-xl shadow-sm p-6">
            <div className="flex items-center gap-3 mb-4">
              <FileText className="w-5 h-5 text-muted-foreground" />
              <h2 className="font-medium">Resource Center</h2>
            </div>

            <div className="space-y-2">
              <Button
                variant="ghost"
                className="w-full justify-start text-left h-auto py-3"
                asChild
              >
                <a href="#benefits">
                  <div>
                    <div className="font-medium text-sm">
                      Executive Benefits Guide
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Current year summary
                    </div>
                  </div>
                </a>
              </Button>
              <Button
                variant="ghost"
                className="w-full justify-start text-left h-auto py-3"
                asChild
              >
                <a href="#expenses">
                  <div>
                    <div className="font-medium text-sm">Expense Policy</div>
                    <div className="text-xs text-muted-foreground">
                      Reimbursement guidelines
                    </div>
                  </div>
                </a>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
