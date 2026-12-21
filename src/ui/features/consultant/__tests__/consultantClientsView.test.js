import { describe, expect, it } from "vitest";

import {
  RISK_FILTERS,
  SORT_OPTIONS,
  buildClientsCsv,
  clientHealthBand,
  countClientsByBand,
  selectConsultantClients,
  totalPatrimonio,
} from "../consultantClientsView.js";

/** Fábrica enxuta — só os campos que o modelo de filtro/ordenação usa. */
function client(over = {}) {
  return {
    organization_id: over.organization_id ?? "org-x",
    organization_name: over.organization_name ?? "Org X",
    client_name: over.client_name ?? "Cliente X",
    health: over.health ?? 80,
    patrimonio: over.patrimonio ?? "1000.00",
    balance: over.balance ?? "0.00",
    currency: "BRL",
    ...over,
  };
}

const ana = client({ organization_id: "a", client_name: "Ana Beatriz", health: 92, patrimonio: "50000.00" });
const bruno = client({ organization_id: "b", client_name: "Bruno Álvares", health: 55, patrimonio: "-2000.00" });
const carla = client({ organization_id: "c", client_name: "Carla Dias", health: 30, patrimonio: "12000.00" });

const all = [ana, bruno, carla];

describe("clientHealthBand", () => {
  it("classifica saudável / atenção / em risco pelas faixas", () => {
    expect(clientHealthBand(92)).toBe("healthy");
    expect(clientHealthBand(70)).toBe("healthy");
    expect(clientHealthBand(69.9)).toBe("attention");
    expect(clientHealthBand(40)).toBe("attention");
    expect(clientHealthBand(39.9)).toBe("risk");
    expect(clientHealthBand(0)).toBe("risk");
  });
});

describe("catálogos (ids em inglês, labels PT-BR)", () => {
  it("expõe os filtros de risco começando por 'all'", () => {
    expect(RISK_FILTERS.map((f) => f.id)).toEqual(["all", "risk", "attention", "healthy", "none"]);
    expect(RISK_FILTERS.every((f) => typeof f.label === "string" && f.label.length > 0)).toBe(true);
  });
  it("expõe as chaves de ordenação saúde/patrimônio/nome", () => {
    expect(SORT_OPTIONS.map((o) => o.id)).toEqual(["health", "patrimonio", "name", "investments"]);
  });
});

describe("selectConsultantClients — busca", () => {
  it("filtra por nome (case-insensitive e ignorando acentos)", () => {
    expect(selectConsultantClients(all, { query: "alvares" }).map((c) => c.organization_id)).toEqual(["b"]);
    expect(selectConsultantClients(all, { query: "ANA" }).map((c) => c.organization_id)).toEqual(["a"]);
  });
  it("também casa pelo nome da organização", () => {
    const withOrg = client({ organization_id: "z", client_name: "Sem Dono", organization_name: "Família Souza" });
    expect(selectConsultantClients([...all, withOrg], { query: "souza" }).map((c) => c.organization_id)).toEqual(["z"]);
  });
  it("query vazia/espaços não filtra nada", () => {
    expect(selectConsultantClients(all, { query: "   " })).toHaveLength(3);
    expect(selectConsultantClients(all, {})).toHaveLength(3);
  });
  it("sem correspondência devolve lista vazia", () => {
    expect(selectConsultantClients(all, { query: "zzz" })).toEqual([]);
  });
});

describe("selectConsultantClients — filtro de risco", () => {
  it("'all' devolve todos", () => {
    expect(selectConsultantClients(all, { riskFilter: "all" })).toHaveLength(3);
  });
  it("filtra por faixa de saúde", () => {
    expect(selectConsultantClients(all, { riskFilter: "healthy" }).map((c) => c.organization_id)).toEqual(["a"]);
    expect(selectConsultantClients(all, { riskFilter: "attention" }).map((c) => c.organization_id)).toEqual(["b"]);
    expect(selectConsultantClients(all, { riskFilter: "risk" }).map((c) => c.organization_id)).toEqual(["c"]);
  });
});

describe("selectConsultantClients — ordenação", () => {
  it("por saúde ascendente (piores primeiro) — default", () => {
    expect(selectConsultantClients(all, {}).map((c) => c.organization_id)).toEqual(["c", "b", "a"]);
  });
  it("por saúde descendente", () => {
    expect(
      selectConsultantClients(all, { sortKey: "health", sortDir: "desc" }).map((c) => c.organization_id),
    ).toEqual(["a", "b", "c"]);
  });
  it("por patrimônio (parseia string decimal, negativo por último no desc)", () => {
    expect(
      selectConsultantClients(all, { sortKey: "patrimonio", sortDir: "desc" }).map((c) => c.organization_id),
    ).toEqual(["a", "c", "b"]);
  });
  it("por nome (localeCompare PT-BR, ignora acento)", () => {
    expect(
      selectConsultantClients(all, { sortKey: "name", sortDir: "asc" }).map((c) => c.organization_id),
    ).toEqual(["a", "b", "c"]);
  });
});

describe("selectConsultantClients — pureza e combinação", () => {
  it("não muta a lista de entrada", () => {
    const input = [...all];
    const snapshot = input.map((c) => c.organization_id);
    selectConsultantClients(input, { sortKey: "health", sortDir: "desc" });
    expect(input.map((c) => c.organization_id)).toEqual(snapshot);
  });
  it("combina busca + filtro + ordenação", () => {
    const extra = client({ organization_id: "d", client_name: "Ana Paula", health: 20, patrimonio: "300.00" });
    const out = selectConsultantClients([...all, extra], {
      query: "ana",
      riskFilter: "risk",
      sortKey: "name",
      sortDir: "asc",
    });
    expect(out.map((c) => c.organization_id)).toEqual(["d"]);
  });
  it("entrada não-array devolve []", () => {
    expect(selectConsultantClients(null, {})).toEqual([]);
    expect(selectConsultantClients(undefined, {})).toEqual([]);
  });
});

describe("countClientsByBand", () => {
  it("conta all + por faixa de saúde", () => {
    // ana 92 (healthy), bruno 55 (attention), carla 30 (risk)
    expect(countClientsByBand(all)).toEqual({ all: 3, healthy: 1, attention: 1, risk: 1, none: 0 });
  });
  it("tolera entrada ausente", () => {
    expect(countClientsByBand(null)).toEqual({ all: 0, healthy: 0, attention: 0, risk: 0, none: 0 });
  });
});

describe("totalPatrimonio", () => {
  it("soma o patrimônio (parse de string)", () => {
    // 50000 + (−2000) + 12000 = 60000
    expect(totalPatrimonio(all)).toEqual([{ currency: "BRL", amount: 60000 }]);
  });
  it("tolera entrada ausente", () => {
    expect(totalPatrimonio(undefined)).toEqual([]);
  });
});

describe("buildClientsCsv", () => {
  it("gera CSV com header + uma linha por cliente e sanitiza ; nos textos", () => {
    const csv = buildClientsCsv([
      { client_name: "Ana;Souza", organization_name: "Org A", health: 92.4, patrimonio: "50000.00", balance: "1000.00", savings_pct: 10, debt_pct: 20, last_active: "2026-06-28" },
    ]);
    const lines = csv.split("\n");
    expect(lines[0]).toBe("Cliente;Organização;Saúde;Patrimônio;Saldo;Poupança %;Dívida %;Comprometimento completo;Última atividade");
    // ";" no nome vira espaço para não quebrar colunas; saúde arredonda
    expect(lines[1]).toBe("Ana Souza;Org A;92;50000;1000;10;20;;2026-06-28");
  });
  it("coluna de comprometimento só com o número; 'Comprometimento completo' = sim/não, vazia se o campo faltar", () => {
    const base = { client_name: "A", organization_name: "O", health: 50, patrimonio: "1", balance: "1", savings_pct: 1, debt_pct: 59.1, last_active: "2026-06-28" };
    const lines = buildClientsCsv([{ ...base, debt_pct_complete: false }, { ...base, debt_pct_complete: true }, base]).split("\n");
    expect(lines[0]).toContain("Dívida %;Comprometimento completo;Última atividade");
    expect(lines[1]).toBe("A;O;50;1;1;1;59.1;não;2026-06-28");
    expect(lines[2]).toBe("A;O;50;1;1;1;59.1;sim;2026-06-28");
    expect(lines[3]).toBe("A;O;50;1;1;1;59.1;;2026-06-28");
  });
  it("tolera entrada ausente (só header)", () => {
    expect(buildClientsCsv(null).split("\n")).toHaveLength(1);
  });
});

/**
 * fincla-api#537: ordenar por patrimônio comparava o número cru de cada cliente,
 * cada um na sua moeda — US$ 10 mil ficava "abaixo" de R$ 20 mil.
 */
describe("selectConsultantClients — patrimônio em moedas diferentes (#537)", () => {
  const usd = { organization_id: "a", client_name: "Ana", currency: "USD", patrimonio: 10000, patrimonio_converted: 52500, health: 50 };
  const brl = { organization_id: "b", client_name: "Bia", currency: "BRL", patrimonio: 20000, patrimonio_converted: 20000, health: 50 };
  const semCotacao = { organization_id: "c", client_name: "Caio", currency: "EUR", patrimonio: 90000, patrimonio_converted: null, health: 50 };

  it("ordena pelo valor convertido para a moeda de leitura", () => {
    const desc = selectConsultantClients([brl, usd], { sortKey: "patrimonio", sortDir: "desc" });
    expect(desc.map((c) => c.client_name)).toEqual(["Ana", "Bia"]);
  });

  it("sem cotação (convertido null) vai para o fim, mesmo com o cru maior", () => {
    const desc = selectConsultantClients([semCotacao, brl, usd], { sortKey: "patrimonio", sortDir: "desc" });
    expect(desc.map((c) => c.client_name)).toEqual(["Ana", "Bia", "Caio"]);
  });
});
