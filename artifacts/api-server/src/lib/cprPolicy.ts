export const CPR_SESSIONS = [
  { id: "2027-01-NM", state: "New Mexico", label: "Jan 15–17, 2027", dates: "Fri–Sun, January 15–17, 2027", deadline: "2026-12-15" },
  { id: "2027-02-CO", state: "Colorado", label: "Feb 19–21, 2027", dates: "Fri–Sun, February 19–21, 2027", deadline: "2027-01-15" },
  { id: "2027-03-NY", state: "New York", label: "Mar 19–21, 2027", dates: "Fri–Sun, March 19–21, 2027", deadline: "2027-02-15" },
  { id: "2027-04-CA", state: "California", label: "Apr 30–May 2, 2027", dates: "Fri–Sun, April 30–May 2, 2027", deadline: "2027-03-15" },
] as const;

export const CPR_LATE_PRICES = { etm: 499, hcp: 799, corp: 1199 } as const;

export function denverDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

export function cprPrice(sessionId: string, type: keyof typeof CPR_LATE_PRICES, now = new Date()) {
  const session = CPR_SESSIONS.find((s) => s.id === sessionId);
  if (!session) throw new Error("Unknown CPR session");
  const rsvp_date = denverDate(now);
  return { rsvp_date, price: rsvp_date <= session.deadline ? 0 : CPR_LATE_PRICES[type] };
}

// Protect spreadsheet readers from formula injection as well as CSV delimiters.
export function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
