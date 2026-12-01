export type IntegrationProvider =
  | "google_intake"
  | "email"
  | "current_lms"
  | "moodle"
  | "meetings"
  | "messaging"
  | "payroll"
  | "positions"
  | "cna_buddy";
export type PortalRole = "admin" | "etm";

export const integrationProviders: Record<IntegrationProvider, {
  label: string;
  description: string;
  capability: string;
  workspace: boolean;
  roles: readonly PortalRole[];
  approvedOrigins: readonly string[];
}> = {
  google_intake: { label: "Google intake", description: "Application intake and form submissions.", capability: "intake", workspace: false, roles: ["admin"], approvedOrigins: [] },
  email: { label: "Transactional email", description: "Invitation and portal notification delivery.", capability: "email", workspace: false, roles: ["admin"], approvedOrigins: [] },
  current_lms: { label: "Legacy LMS", description: "Mandatory training modules and completion certificates.", capability: "training", workspace: true, roles: ["admin", "etm"], approvedOrigins: [] },
  moodle: { label: "Moodle", description: "Executive training and learning records.", capability: "training", workspace: true, roles: ["admin", "etm"], approvedOrigins: [] },
  meetings: { label: "Meetings", description: "Scheduled briefings and secure video meetings.", capability: "meetings", workspace: true, roles: ["admin", "etm"], approvedOrigins: ["https://zoom.us", "https://teams.microsoft.com", "https://meet.google.com", "https://webex.com"] },
  messaging: { label: "Messaging", description: "Internal communications and secure messaging.", capability: "messaging", workspace: true, roles: ["admin", "etm"], approvedOrigins: ["https://slack.com", "https://teams.microsoft.com"] },
  payroll: { label: "Payroll", description: "Summary-only pay information and payroll self-service.", capability: "payroll", workspace: true, roles: ["admin", "etm"], approvedOrigins: ["https://my.adp.com", "https://workforcenow.adp.com", "https://paychexflex.com", "https://app.gusto.com", "https://login.paylocity.com"] },
  positions: { label: "Opportunities", description: "Internal openings and provider application status.", capability: "positions", workspace: true, roles: ["admin", "etm"], approvedOrigins: ["https://myworkdayjobs.com", "https://workday.com", "https://applytojob.com"] },
  cna_buddy: { label: "CNA Buddy", description: "CNA training, cohorts, clinical tracking, and tutoring.", capability: "lms", workspace: true, roles: ["admin", "etm"], approvedOrigins: ["https://cnabuddy.app"] },
};

export function isIntegrationProvider(value: string): value is IntegrationProvider {
  return Object.prototype.hasOwnProperty.call(integrationProviders, value);
}

export function canRoleAccessProvider(role: PortalRole, provider: IntegrationProvider): boolean {
  return integrationProviders[provider].roles.includes(role);
}

function configuredOrigins(provider: IntegrationProvider, value = process.env.ETM_INTEGRATION_ALLOWED_ORIGINS): string[] {
  if (!value) return [];
  return value.split(",").flatMap((entry) => {
    const [entryProvider, origin] = entry.trim().split("=", 2);
    if (entryProvider !== provider || !origin) return [];
    try {
      const parsed = new URL(origin);
      return parsed.protocol === "https:" && parsed.pathname === "/" && !parsed.search && !parsed.hash && !parsed.username && !parsed.password
        ? [parsed.origin]
        : [];
    } catch {
      return [];
    }
  });
}

export function normalizeProviderLaunchUrl(provider: IntegrationProvider, value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("Provider URL must be a valid HTTPS base URL");
  }
  if (
    parsed.protocol !== "https:"
    || parsed.pathname !== "/"
    || parsed.search
    || parsed.hash
    || parsed.username
    || parsed.password
  ) {
    throw new Error("Provider URL must be an HTTPS origin without credentials, paths, query parameters, or fragments");
  }
  const allowedOrigins = new Set([
    ...integrationProviders[provider].approvedOrigins,
    ...(provider === "cna_buddy" ? [] : configuredOrigins(provider)),
  ]);
  if (!allowedOrigins.has(parsed.origin)) {
    throw new Error("This provider origin is not approved. Add it to ETM_INTEGRATION_ALLOWED_ORIGINS before connecting.");
  }
  return parsed.origin;
}