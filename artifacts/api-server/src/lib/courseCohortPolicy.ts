import type { CourseCohortInput } from "@workspace/api-zod";

export type CourseScheduleInput = Omit<CourseCohortInput, "sessions"> & {
  sessions: (Omit<CourseCohortInput["sessions"][number], "startsAt" | "endsAt"> & {
    startsAt: string | Date; endsAt: string | Date;
  })[];
};
type NormalizedCourseInput = Omit<CourseCohortInput, "sessions"> & {
  sessions: (Omit<CourseCohortInput["sessions"][number], "startsAt" | "endsAt"> & {
    startsAt: string; endsAt: string;
  })[];
};
const time = (value: string | Date) => new Date(value).getTime();

export const COURSE_CAPACITY = 8;
const SCHEDULE_RULES = {
  "cpr-bls-provider": {
    classes: 1, minutes: 360, videos: 0, capacity: COURSE_CAPACITY,
    durationError: "The CPR/BLS Provider class must last 6 hours.",
    openingError: "Add one six-hour CPR/BLS Provider class before opening enrollment.",
  },
  "cpr-instructor": {
    classes: 2, minutes: 300, videos: 1, capacity: COURSE_CAPACITY,
    durationError: "Every Instructor class day must last 5 hours.",
    openingError: "Add two five-hour class days and a separate one-hour video day before opening enrollment.",
  },
  "cna-consultation": {
    classes: 1, minutes: 30, videos: 0, capacity: 1,
    durationError: "The CNA consultation must last 30 minutes.",
    openingError: "Add one thirty-minute CNA consultation before opening booking.",
  },
  "cna-course": {
    classes: 14, minutes: 480, videos: 0, capacity: COURSE_CAPACITY,
    durationError: "Every CNA class day must last 8 hours.",
    openingError: "Add all 14 eight-hour CNA days before opening enrollment.",
  },
} as const;

export function courseCapacity(slug: CourseScheduleInput["offeringSlug"]) {
  return SCHEDULE_RULES[slug].capacity;
}
export const COURSE_INSTRUCTORS = [
  { id: "faith-abulu", name: "Faith O. Abulu, RN BSN MS CCPRI", state: "New Mexico" },
  { id: "lilian-osoro", name: "Lilian Osoro, RN", state: "New Mexico" },
  { id: "stephnel-okwen", name: "Stephnel T. Okwen, RN BSN", state: "New Mexico" },
  { id: "wali-shakur", name: "Wali A. Shakur, RN BSN CCPRI", state: "New Mexico" },
  { id: "jerrica-jackson", name: "Jerrica J. Jackson, LPN", state: "Texas" },
  { id: "tigi-melese", name: "Tigi T. Melese, RN BSN CCPRI", state: "Colorado" },
  { id: "salah-abufeddah", name: "Salah Abufeddah, RN CCPRI", state: "New Mexico" },
] as const;

export function normalizeCourseInput(input: CourseScheduleInput): NormalizedCourseInput {
  return {
    ...input,
    title: input.title.trim(),
    timezone: input.timezone.trim(),
    sessions: input.sessions.map((session) => ({
      ...session, location: session.location.trim(),
      startsAt: new Date(session.startsAt).toISOString(),
      endsAt: new Date(session.endsAt).toISOString(),
    })).sort((a, b) => time(a.startsAt) - time(b.startsAt)),
  };
}

export function validateCourseSchedule(
  input: CourseScheduleInput,
  publish = false,
  now = new Date(),
): string | null {
  const rule = SCHEDULE_RULES[input.offeringSlug];
  if (!rule) return "Select a valid training offering.";
  if (!input.title.trim()) return "Enter a course title.";
  if (!COURSE_INSTRUCTORS.some((instructor) => instructor.id === input.instructorId)) {
    return "Select an instructor from the approved roster.";
  }
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: input.timezone, year: "numeric", month: "2-digit", day: "2-digit",
    });
  } catch {
    return "Select a valid IANA timezone.";
  }
  const localDays = new Set<string>();
  let classes = 0;
  let videos = 0;
  let lastEnd = -Infinity;
  for (const session of [...input.sessions].sort((a, b) => time(a.startsAt) - time(b.startsAt))) {
    const start = time(session.startsAt);
    const end = time(session.endsAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      return "Every session needs a valid start and end time.";
    }
    if (!session.location.trim() || /[\u0000-\u001f\u007f]/.test(session.location)) {
      return "Enter a location or video service for every session.";
    }
    if (publish && start <= now.getTime()) return "Every course day must start in the future before enrollment opens.";
    if (start < lastEnd) return "Course sessions cannot overlap.";
    lastEnd = end;
    const day = formatter.format(new Date(start));
    if (localDays.has(day) || formatter.format(new Date(end - 1)) !== day) {
      return "Each session must occupy a separate day in the course timezone.";
    }
    localDays.add(day);
    const minutes = (end - start) / 60_000;
    if (session.kind === "class") {
      classes++;
      if (minutes !== rule.minutes) return rule.durationError;
    } else if (session.kind === "video") {
      videos++;
      if (input.offeringSlug !== "cpr-instructor" || minutes !== 60) return "Only the Instructor course includes a separate 1-hour video day.";
    } else {
      return "Select a valid session type.";
    }
  }
  const requiredClasses = rule.classes;
  const requiredVideos = rule.videos;
  if (classes > requiredClasses || videos > requiredVideos) return "This schedule has more sessions than the course requires.";
  if (publish && (classes !== requiredClasses || videos !== requiredVideos)) {
    return rule.openingError;
  }
  return null;
}

export function courseHasStarted(sessions: { startsAt: string | Date }[], now = new Date()): boolean {
  return sessions.length === 0 || sessions.some((session) => !Number.isFinite(time(session.startsAt)) || time(session.startsAt) <= now.getTime());
}

export function canTransitionCourseStatus(
  from: "draft" | "open" | "closed" | "cancelled",
  to: "open" | "closed" | "cancelled",
): boolean {
  if (from === "cancelled") return to === "cancelled";
  if (from === "draft") return to === "open" || to === "cancelled";
  return true;
}
