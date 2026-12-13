import { describe, expect, it } from "vitest";

import { T22 } from "../../../../time/__tests__/instants.js";
import { buildUserTimezoneOptions } from "../userTimezoneOptions.js";

const SP = "America/Sao_Paulo";
const base = { organizationZone: SP, deviceZone: "Asia/Tokyo", chosen: null, now: T22 };
const keys = (options) => options.map((option) => option.key);

describe("Seu fuso options (§2.4)", () => {
  it("organization first, device second; with no saved zone the organization is selected", () => {
    const options = buildUserTimezoneOptions(base);
    expect(keys(options)).toEqual(["organization", "device"]);
    expect(options.map((option) => option.selected)).toEqual([true, false]);
    expect(options[0]).toMatchObject({ value: null, title: "Usar o da organização", meta: "Brasília · sáb, 12/12 · 22:00", hour: null });
    expect(options[1]).toMatchObject({ value: "Asia/Tokyo", title: "Tóquio", meta: "Japão · Asia/Tokyo · do seu aparelho", hour: "10:00" });
  });

  it("F-Z5: the device option is hidden when the device zone is equivalent to the organization's", () => {
    expect(keys(buildUserTimezoneOptions({ ...base, deviceZone: "America/Fortaleza" }))).toEqual(["organization"]);
    expect(keys(buildUserTimezoneOptions({ ...base, deviceZone: SP }))).toEqual(["organization"]);
  });

  it("no device zone (unavailable): no device option", () => {
    expect(keys(buildUserTimezoneOptions({ ...base, deviceZone: null }))).toEqual(["organization"]);
  });

  it("saved zone equal to the device one selects the device option, no third option", () => {
    const options = buildUserTimezoneOptions({ ...base, chosen: "Asia/Tokyo" });
    expect(keys(options)).toEqual(["organization", "device"]);
    expect(options.find((option) => option.selected).key).toBe("device");
  });

  it("a saved zone that is neither shows as the third option, selected, without 'do seu aparelho'", () => {
    const options = buildUserTimezoneOptions({ ...base, chosen: "Europe/Lisbon" });
    expect(keys(options)).toEqual(["organization", "device", "saved"]);
    expect(options[2]).toMatchObject({ value: "Europe/Lisbon", selected: true, meta: expect.stringMatching(/^Portugal · Europe\/Lisbon$/) });
  });

  it("a zone outside the catalog uses the F-F8 name and no country", () => {
    const options = buildUserTimezoneOptions({ ...base, chosen: "Africa/Bissau" });
    expect(options[2]).toMatchObject({ title: "Bissau", meta: "Africa/Bissau" });
  });

  it("an own zone equal to the organization's still shows as the user's own (selected third option), so they can switch back", () => {
    const options = buildUserTimezoneOptions({ ...base, chosen: SP });
    expect(keys(options)).toEqual(["organization", "device", "saved"]);
    expect(options.find((option) => option.selected)).toMatchObject({ key: "saved", value: SP });
    expect(options[0].selected).toBe(false);
  });
});
