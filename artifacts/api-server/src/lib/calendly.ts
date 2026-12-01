import { ReplitConnectors } from "@replit/connectors-sdk";
import type { CalendlyClassOffering } from "@workspace/api-zod";

export type CalendlyEventType = {
  name?: unknown;
  scheduling_url?: unknown;
  active?: unknown;
  duration?: unknown;
  duration_options?: unknown;
};

export type CalendlyOfferingDefinition = {
  slug: CalendlyClassOffering["slug"];
  title: string;
  description: string;
  category: string;
  recommendedDurationMinutes: number;
  durationLabel: string;
  schedulingNote: string;
  eventNames: readonly string[];
  // Multi-day courses must not be exposed as a single Calendly appointment.
  bookingDurationMinutes: number | null;
};

export const OFFERINGS = [
  {
    slug: "cpr-bls-provider",
    title: "CPR / BLS Provider Class",
    description:
      "Schedule a CPR and BLS Provider class with an HCHC instructor.",
    category: "Provider certification",
    recommendedDurationMinutes: 360,
    durationLabel: "6 hours",
    schedulingNote: "Class dates to be announced. Maximum 8 attendees.",
    eventNames: ["CPR BLS Provider Class", "CPR BLS Provider"],
    bookingDurationMinutes: 360,
  },
  {
    slug: "cpr-instructor",
    title: "CPR / BLS Instructor Class",
    description:
      "Two 5-hour class days, plus a separate day with 1 hour of video. Video services are provided through Moodle and CNA Buddy.",
    category: "Instructor development",
    recommendedDurationMinutes: 660,
    durationLabel: "2 days × 5 hours + 1 video hour",
    schedulingNote: "Enroll through the portal to reserve every course day together. Dates to be announced. Maximum 8 attendees.",
    eventNames: ["CPR BLS Instructor Class", "CPR Instructor Class"],
    bookingDurationMinutes: null,
  },
  {
    slug: "cna-consultation",
    title: "CNA Consultation",
    description: "Book a consultation to discuss CNA education and course enrollment.",
    category: "CNA consultation",
    recommendedDurationMinutes: 30,
    durationLabel: "30 minutes",
    schedulingNote: "Consultation only; this does not reserve a place in the full CNA course.",
    eventNames: ["CNA Consultation"],
    bookingDurationMinutes: 30,
  },
  {
    slug: "cna-course",
    title: "CNA Full Course",
    description:
      "A 14-day CNA course with 8 hours of instruction each day (112 hours total). This is separate from the CNA consultation.",
    category: "CNA education",
    recommendedDurationMinutes: 6720,
    durationLabel: "14 days × 8 hours (112 hours total)",
    schedulingNote: "Enroll through the portal to reserve all 14 course days together. Dates to be announced. Maximum 8 attendees.",
    eventNames: ["CNA Full Course", "CNA Course Class"],
    bookingDurationMinutes: null,
  },
] as const satisfies readonly CalendlyOfferingDefinition[];

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function matchCalendlyEventType(
  offering: CalendlyOfferingDefinition,
  eventTypes: CalendlyEventType[],
): CalendlyEventType | undefined {
  if (offering.bookingDurationMinutes === null) return undefined;
  const normalizeName = (value: unknown) => text(value)
    .toLowerCase()
    .replace(/^hchc(?:usa)?\b\s*/, "")
    .replace(/\band\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  const names = offering.eventNames.map(normalizeName);
  const matching = eventTypes.filter((event) => {
    const options = event.duration_options;
    return event.active === true
      && names.includes(normalizeName(event.name))
      && event.duration === offering.bookingDurationMinutes
      && (options == null || (Array.isArray(options)
        && options.every((duration) => duration === offering.bookingDurationMinutes)));
  });
  // A duplicate name is ambiguous: never choose whichever happens to come first.
  return matching.length === 1 ? matching[0] : undefined;
}

export function validCalendlySchedulingUrl(value: unknown): string | null {
  const raw = text(value);
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.hostname === "calendly.com"
      && !url.username && !url.password && !url.port
      && url.pathname.split("/").filter(Boolean).length >= 2
      ? url.href : null;
  } catch {
    return null;
  }
}

export function buildCalendlyOfferings(eventTypes: CalendlyEventType[]): CalendlyClassOffering[] {
  return OFFERINGS.map((offering) => {
    const eventType = matchCalendlyEventType(offering, eventTypes);
    const schedulingUrl = validCalendlySchedulingUrl(eventType?.scheduling_url);
    return {
      slug: offering.slug,
      title: offering.title,
      description: offering.description,
      category: offering.category,
      recommendedDurationMinutes: offering.recommendedDurationMinutes,
      durationLabel: offering.durationLabel,
      schedulingNote: offering.schedulingNote,
      calendlyEventTypeName: text(eventType?.name) || "Calendly event type not configured",
      schedulingUrl,
      providerConfigured: schedulingUrl !== null,
    };
  });
}

export async function getCalendlyClassOfferings(): Promise<{
  connected: boolean;
  accountName: string | null;
  timezone: string | null;
  offerings: CalendlyClassOffering[];
}> {
  const connectors = new ReplitConnectors();
  const meResponse = await connectors.proxy("calendly", "/users/me", {
    method: "GET",
  });
  if (!meResponse.ok) {
    throw new Error(
      `Calendly account request failed with status ${meResponse.status}`,
    );
  }
  const me = (await meResponse.json()) as {
    resource?: { uri?: unknown; name?: unknown; timezone?: unknown };
  };
  const userUri = text(me.resource?.uri);
  if (!userUri) throw new Error("Calendly did not return a connected user URI");

  const eventTypesResponse = await connectors.proxy(
    "calendly",
    `/event_types?user=${encodeURIComponent(userUri)}&active=true&count=100`,
    { method: "GET" },
  );
  if (!eventTypesResponse.ok) {
    throw new Error(
      `Calendly event type request failed with status ${eventTypesResponse.status}`,
    );
  }
  const eventTypesBody = (await eventTypesResponse.json()) as {
    collection?: CalendlyEventType[];
    pagination?: { next_page_token?: unknown };
  };
  if (!Array.isArray(eventTypesBody.collection)) {
    throw new Error("Calendly returned an invalid event catalogue");
  }
  // Do not enable a possibly ambiguous match from an incomplete catalogue.
  if (eventTypesBody.pagination?.next_page_token) {
    throw new Error("Calendly event catalogue requires pagination before matching");
  }
  const eventTypes = eventTypesBody.collection;
  if (eventTypes.some((event) => !event || typeof event !== "object")) {
    throw new Error("Calendly returned an invalid event type");
  }

  return {
    connected: true,
    accountName: text(me.resource?.name) || null,
    timezone: text(me.resource?.timezone) || null,
    offerings: buildCalendlyOfferings(eventTypes),
  };
}
