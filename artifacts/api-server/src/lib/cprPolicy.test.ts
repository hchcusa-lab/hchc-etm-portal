import test from "node:test";
import assert from "node:assert/strict";
import { CPR_SESSIONS, CPR_LATE_PRICES, cprPrice, csvCell, denverDate } from "./cprPolicy.ts";
import { CreateCprSignupBody, UpdateCprSignupBody, UpdateCprSignupParams } from "../../../../lib/api-zod/src/generated/api.ts";

for (const session of CPR_SESSIONS) {
  test(`${session.id}: inclusive Denver deadline and all three late prices`, () => {
    const offset = session.deadline.startsWith("2027-03") ? "-06:00" : "-07:00";
    const lastFreeInstant = new Date(`${session.deadline}T23:59:59.999${offset}`);
    const firstPaidInstant = new Date(lastFreeInstant.getTime() + 1);
    for (const type of Object.keys(CPR_LATE_PRICES) as (keyof typeof CPR_LATE_PRICES)[]) {
      assert.equal(cprPrice(session.id, type, lastFreeInstant).price, 0);
      assert.equal(cprPrice(session.id, type, firstPaidInstant).price, CPR_LATE_PRICES[type]);
    }
    assert.equal(cprPrice(session.id, "etm", new Date(`${session.deadline}T00:00:00${offset}`)).price, 0);
  });
}
test("Denver day is not the UTC or browser calendar day", () => {
  assert.equal(denverDate(new Date("2026-12-16T06:59:59Z")), "2026-12-15");
  assert.equal(denverDate(new Date("2026-12-16T07:00:00Z")), "2026-12-16");
});
test("unknown session cannot receive a price", () => {
  assert.throws(() => cprPrice("fake", "etm"));
});
test("CSV quotes delimiters and neutralizes spreadsheet formulas", () => {
  assert.equal(csvCell('A, "B"'), '"A, ""B"""');
  for (const input of ["=1+1", "+123", "-1", "@SUM(A1)", " \t=HYPERLINK()", "\rHello"]) {
    assert.ok(csvCell(input).startsWith('"\''));
  }
  assert.equal(csvCell(false), '"false"');
});

test("registration accepts only the client-owned fields and bounded valid inputs", () => {
  const valid = { session_id: "2027-01-NM", name: "CPR Test", credentials: "RN", email: "cpr-test@example.com", phone: "", type: "etm" };
  const schema = CreateCprSignupBody.strict();
  assert.ok(schema.safeParse(valid).success);
  for (const forged of [{ user_id: "other" }, { price: 0 }, { rsvp_date: "2026-01-01" }, { paid: true }, { certified: true }]) {
    assert.equal(schema.safeParse({ ...valid, ...forged }).success, false);
  }
  for (const invalid of [{ name: "x".repeat(121) }, { credentials: "x".repeat(121) }, { phone: "x".repeat(41) },
    { email: "not-email" }, { session_id: "fake" }, { type: "admin" }]) {
    assert.equal(schema.safeParse({ ...valid, ...invalid }).success, false);
  }
});

test("admin update rejects ownership, pricing, invalid boolean types and oversized notes", () => {
  const schema = UpdateCprSignupBody.strict();
  assert.ok(schema.safeParse({ paid: true, certified: false, notes: "" }).success);
  for (const invalid of [{ paid: "false" }, { user_id: "other" }, { price: 499 }, { notes: "x".repeat(2001) }]) {
    assert.equal(schema.safeParse(invalid).success, false);
  }
  assert.equal(UpdateCprSignupParams.safeParse({ id: "../other" }).success, false);
});
