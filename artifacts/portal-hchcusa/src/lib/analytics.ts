type AnalyticsData = Record<string, string | number | boolean>;

declare global {
  interface Window {
    umami?: {
      track(name: string, data?: AnalyticsData): void | Promise<unknown>;
    };
  }
}

export function trackEvent(name: string, data?: AnalyticsData): void {
  if (typeof window === "undefined") return;

  try {
    const result = window.umami?.track(name, data);
    // The injected tracker may also fail asynchronously (for example offline).
    void Promise.resolve(result).catch(() => {});
  } catch {
    // Analytics failures must never interrupt portal workflows.
  }
}