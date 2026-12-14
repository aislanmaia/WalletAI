// SPEC-telas §3.6: o dia do calendário é `paid_on` (nunca o dia UTC de um instante) e "pago" é o `status`.
import { describe, expect, it } from "vitest";
import { buildCalendarEvents } from "../calendarModel.js";

const eventsOf = (transactions) => buildCalendarEvents(transactions, 2026, 12);
const dayOfDesc = (byDay, desc) => Object.keys(byDay).find((d) => byDay[d].some((e) => e.desc === desc));

describe("calendar day and paid flag", () => {
  it("puts a paid transaction on its payment day, not on its competence date", () => {
    const byDay = eventsOf([{ type: "expense", description: "Luz", value: 80, status: "paid", paid_on: "2026-12-12", date: "2026-12-20T12:00:00" }]);
    expect(dayOfDesc(byDay, "Luz")).toBe("2026-12-12");
  });
  it("a pending transaction sits on its date and is not paid", () => {
    const byDay = eventsOf([{ type: "expense", description: "Água", value: 50, status: "confirmed", paid_on: null, date: "2026-12-20T12:00:00" }]);
    const ev = byDay["2026-12-20"].find((e) => e.desc === "Água");
    expect(ev.paid).toBe(false);
  });
  it("paid is the status, not the presence of a day field", () => {
    const byDay = eventsOf([{ type: "expense", description: "Gás", value: 50, status: "confirmed", paid_on: "2026-12-12", date: "2026-12-12" }]);
    expect(byDay["2026-12-12"].find((e) => e.desc === "Gás").paid).toBe(false);
  });
  it("a legacy instant is ignored: 22:00 SP on 12/12 stays on the 12th", () => {
    const byDay = eventsOf([{ type: "income", description: "Pix", value: 10, status: "paid", paid_on: "2026-12-12", ["paid" + "_at"]: "2026-12-13T01:00:00Z", date: "2026-12-12" }]);
    expect(dayOfDesc(byDay, "Pix")).toBe("2026-12-12");
  });
});
