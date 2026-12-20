import { beforeEach, describe, expect, it } from "vitest";
import { emitCreditCardCreated } from "../../../../api/creditCardEvents";
import { clearDashboardCache } from "../dashboardCache.js";
import {
  clearOverviewCache,
  overviewCacheGeneration,
  overviewKey,
  readOverviewCache,
  readOverviewFor,
  sectionsKey,
  writeOverviewCache,
} from "../overviewCache.js";

const full = (org, tag = "x") => ({ organization_id: org, tag, section_errors: [] });
const req = (over = {}) => ({ organizationId: "o1", dateStart: "2026-12-01", dateEnd: "2026-12-31", recentLimit: 4, upcomingDays: 14, ...over });

beforeEach(() => clearDashboardCache());

describe("overviewKey", () => {
  it("é org|date_start|date_end|sections|recent_limit|upcoming_days", () => {
    expect(overviewKey(req())).toBe("o1|2026-12-01|2026-12-31||4|14");
    expect(overviewKey(req({ sections: ["totals", "balance"] }))).toBe("o1|2026-12-01|2026-12-31|balance,totals|4|14");
  });
  it("ordem e espaços das seções não criam entradas diferentes", () => {
    expect(sectionsKey("b, a")).toBe(sectionsKey(["a", "b"]));
    expect(sectionsKey([])).toBe("");
  });
  it("cada parte da chave separa entradas", () => {
    const base = overviewKey(req());
    for (const v of [{ organizationId: "o2" }, { dateStart: "2026-12-02" }, { dateEnd: "2026-12-30" }, { sections: ["totals"] }, { recentLimit: 5 }, { upcomingDays: 7 }]) {
      expect(overviewKey(req(v))).not.toBe(base);
    }
  });
});

describe("overviewCache", () => {
  it("guarda e devolve resposta completa", () => {
    const k = overviewKey(req());
    expect(writeOverviewCache(k, full("o1"))).toBe(true);
    expect(readOverviewCache(k).organization_id).toBe("o1");
  });

  it("resposta com section_errors não é guardada", () => {
    const k = overviewKey(req());
    expect(writeOverviewCache(k, { ...full("o1"), section_errors: [{ section: "totals" }] })).toBe(false);
    expect(readOverviewCache(k)).toBeNull();
  });

  it("não sobrescreve o guardado bom com uma resposta degradada", () => {
    const k = overviewKey(req());
    writeOverviewCache(k, full("o1", "bom"));
    writeOverviewCache(k, { ...full("o1", "ruim"), section_errors: [{ section: "totals" }] });
    expect(readOverviewCache(k).tag).toBe("bom");
  });

  it("clearOverviewCache zera tudo e recusa escrita de geração anterior", () => {
    const k = overviewKey(req());
    const g = overviewCacheGeneration();
    writeOverviewCache(k, full("o1"));
    clearOverviewCache();
    expect(readOverviewCache(k)).toBeNull();
    expect(overviewCacheGeneration()).toBe(g + 1);
    expect(writeOverviewCache(k, full("o1"), g)).toBe(false);
    expect(readOverviewCache(k)).toBeNull();
  });

  it("clearDashboardCache (logout) limpa o cache do overview", () => {
    const k = overviewKey(req());
    writeOverviewCache(k, full("o1"));
    clearDashboardCache();
    expect(readOverviewCache(k)).toBeNull();
  });

  it("cartão criado derruba só as entradas da organização", () => {
    const k1 = overviewKey(req());
    const k2 = overviewKey(req({ organizationId: "o2" }));
    writeOverviewCache(k1, full("o1"));
    writeOverviewCache(k2, full("o2"));
    emitCreditCardCreated("o1");
    expect(readOverviewCache(k1)).toBeNull();
    expect(readOverviewCache(k2)).not.toBeNull();
  });

  it("tem teto: as entradas mais antigas saem primeiro", () => {
    for (let i = 0; i < 30; i += 1) writeOverviewCache(overviewKey(req({ dateEnd: `d${i}` })), full("o1", String(i)));
    expect(readOverviewCache(overviewKey(req({ dateEnd: "d0" })))).toBeNull();
    expect(readOverviewCache(overviewKey(req({ dateEnd: "d29" })))).not.toBeNull();
  });
});

describe("carimbo da entrada (token, moeda base, dia)", () => {
  const stamp = { token: 1, currency: "BRL", day: "2026-12-17" };
  const key = overviewKey(req());
  beforeEach(() => {
    clearOverviewCache();
    writeOverviewCache(key, full("o1"), undefined, stamp);
  });

  it("mesmo carimbo: vale como atual", () => {
    expect(readOverviewFor(key, stamp)).toMatchObject({ stale: false });
  });
  it("outro token ou outra moeda base: volta, mas como `stale`", () => {
    expect(readOverviewFor(key, { ...stamp, token: 2 })).toMatchObject({ stale: true });
    expect(readOverviewFor(key, { ...stamp, currency: "USD" })).toMatchObject({ stale: true });
  });
  it("moeda ainda desconhecida não conta como outra moeda", () => {
    expect(readOverviewFor(key, { ...stamp, currency: null })).toMatchObject({ stale: false });
  });
  it("outro dia: a entrada não vale, nem como quadro", () => {
    expect(readOverviewFor(key, { ...stamp, day: "2026-12-18" })).toBeNull();
  });
});
