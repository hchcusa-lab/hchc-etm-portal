const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(value: string | undefined): string | null {
  const normalized = value?.trim().toLowerCase();
  return normalized && emailPattern.test(normalized) ? normalized : null;
}

export function isConfiguredAdminEmail(input: {
  configuredEmail: string | undefined;
  verifiedEmail: string | undefined;
}): boolean {
  const configuredEmail = normalizeEmail(input.configuredEmail);
  const verifiedEmail = normalizeEmail(input.verifiedEmail);
  return Boolean(configuredEmail && verifiedEmail && configuredEmail === verifiedEmail);
}

export function canBootstrapPortalAdmin(input: {
  nodeEnv: string | undefined;
  configuredEmail: string | undefined;
  verifiedEmail: string | undefined;
  hasAnyPortalUser: boolean;
}): boolean {
  if (input.hasAnyPortalUser) return false;
  if (input.nodeEnv === "development") return true;

  return isConfiguredAdminEmail(input);
}