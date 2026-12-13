// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * T-4 (F-L1..F-L6): "Já paguei" manda `paid_on` = o DIA CIVIL escolhido, nunca um instante (`paid_at`); a data
 * sugerida é o hoje do USUÁRIO; o subtexto e o aviso comparam com o hoje da ORGANIZAÇÃO (servidor).
 * Relógio e fusos fixados pelo teste (instantes T22/T08 da SPEC): nada depende da máquina.
 *
 * Mock só no limite HTTP (`apiClient`) e em `getOrganization`: o modal, `buildCreateTransactionPayload` e
 * `createTransactionForUi` rodam de verdade. Sem `{ timeout }` por teste: vale o teto global de `vite.config.ts`.
 */

vi.mock("../../../../api/client", async () => {
  const actual = await vi.importActual("../../../../api/client");
  return { ...actual, default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});
vi.mock("../../../../api/organizations", () => ({
  getOrganization: vi.fn(), updateOrganizationTimezone: vi.fn(), confirmOrganizationTimezone: vi.fn(),
}));

const MOCK_CATEGORY_OPTIONS = [{ value: "cat-1", label: "Alimentação" }];
const MOCK_CATEGORY_ROWS = [{ id: "cat-1", labelPt: "Alimentação", iconKey: null }];
vi.mock("../../tags/useCategoryTagsData.js", () => ({
  useCategoryTagsData: () => ({ isLoading: false, error: "", options: MOCK_CATEGORY_OPTIONS, categories: MOCK_CATEGORY_ROWS }),
}));
vi.mock("../../tags/useNovaTransacaoDetailTags.js", () => ({
  useNovaTransacaoDetailTags: () => ({
    findByLabel: () => null, ensureDetailTag: vi.fn(), labelForDetailId: () => "", detailTagRowsForCategory: [], error: "",
  }),
}));
const impactState = vi.hoisted(() => ({ preview: null, orgTodayStatus: "ready" }));
vi.mock("../useNovaTransacaoFinancialImpact.js", () => ({
  useNovaTransacaoFinancialImpact: () => ({
    impactLive: true, currency: "BRL", preview: impactState.preview, previewLoading: false, previewError: "", spendingLoading: false, spendingError: "",
    chartData: [], refLineDay: null, showProjLine: false, categoryProjectedEom: null, categoryProjectionMeta: null,
    orgTodayStatus: impactState.orgTodayStatus,
  }),
}));
vi.mock("../useNovaTransacaoPeriodSaldo.js", () => ({
  useNovaTransacaoPeriodSaldo: () => ({ periodBalance: null, loading: false, error: "", live: false }),
  projectedBalanceAfterTx: () => null,
  fmtSaldoLine: () => "",
  clearNovaTransacaoSummaryCache: vi.fn(),
}));

import apiClient from "../../../../api/client";
import { getOrganization } from "../../../../api/organizations";
import { noteIdempotencySupport, resetIdempotencySupportObservation } from "../../../../api/idempotency";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { T08, T22 } from "../../../time/__tests__/instants.js";
import { NovaTransacaoModal } from "../NovaTransacaoModal.jsx";

const HINT_13_12 = "Para você já é 13/12. Na organização ainda é 12/12 (Brasília, 22:00): o valor entra no saldo quando chegar 13/12 lá.";
const org = (over = {}) => ({ id: "org-1", name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12", ...over });
const TOKYO_USER = { id: 1, timezone: "Asia/Tokyo" };

beforeEach(() => {
  impactState.preview = null;
  impactState.orgTodayStatus = "ready";
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T22); // org SP: 12/12 22:00; user Tokyo: 13/12 10:00
  vi.mocked(getOrganization).mockReset().mockResolvedValue(org());
  apiClient.get.mockImplementation((url) => {
    if (url === "/balances") {
      return Promise.resolve({ data: { as_of: "2026-12-12T22:00:00", total: { amount: "0", currency: "BRL" }, consolidation: null,
        accounts: [{ account_id: "acc-a", name: "Conta A", include_in_total: true, balance: { amount: "0", currency: "BRL" } }] } });
    }
    return Promise.resolve({ data: [] });
  });
  apiClient.post.mockImplementation((url, body) => Promise.resolve({ data: { id: 1, ...body }, headers: {} }));
});
afterEach(() => {
  cleanup();
  resetIdempotencySupportObservation();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const preConfig = (extra = {}) => ({
  tipo: "despesa", desc: "Padaria", cat: "Alimentação", categoryTagId: "cat-1", method: "pix", valorInicial: 12,
  tags: [], detailTagIds: [], detailTagDisplayById: {}, ...extra,
});

const BASE_PRE_CONFIG = preConfig(); // identidade estável: um preConfig novo a cada render reabriria o formulário

function Harness({ organizationId = "org-1", organization = org(), user = TOKYO_USER, ...props }) {
  return (
    <ActiveOrganizationProvider organizationId={organizationId} initialOrganization={organization} user={user}>
      <NovaTransacaoModal open onClose={vi.fn()} onTransactionSaved={vi.fn()} isMobile={false} organizationId={organizationId} dataMode="live" preConfig={BASE_PRE_CONFIG} {...props} />
    </ActiveOrganizationProvider>
  );
}

const txPosts = () => apiClient.post.mock.calls.filter(([url]) => url === "/transactions");

async function confirm(user) {
  await user.click(await screen.findByRole("button", { name: /Revisar despesa/i }));
  await user.click(await screen.findByRole("button", { name: /Confirmar despesa/i }));
  await waitFor(() => expect(txPosts().length).toBeGreaterThan(0));
  return txPosts()[txPosts().length - 1][1];
}

describe("NovaTransacaoModal — 'Já paguei' manda o dia civil (F-L5)", () => {
  it("T22: a data sugerida é o hoje do usuário (13/12) e paid_on é esse dia, sem paid_at nem instante", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(await screen.findByRole("switch", { name: "Já paguei" })).toHaveAttribute("aria-checked", "true");
    const body = await confirm(user);
    expect(body.paid_on).toBe("2026-12-13");
    expect(body.paid_at).toBeUndefined();
    expect(body.date).toBe("2026-12-13T12:00:00");
  });

  it("data passada: paid_on é o dia escolhido", async () => {
    const user = userEvent.setup();
    render(<Harness preConfig={preConfig({ dateIso: "2026-12-01" })} />);
    const body = await confirm(user);
    expect(body.paid_on).toBe("2026-12-01");
  });

  it("data futura continua permitida (F-L2): paid_on é o dia futuro", async () => {
    const user = userEvent.setup();
    render(<Harness preConfig={preConfig({ dateIso: "2026-12-20" })} />);
    const body = await confirm(user);
    expect(body.paid_on).toBe("2026-12-20");
  });

  it("com o aparelho em UTC+13 o dia escolhido não escorrega para o dia anterior (nada de toISOString)", async () => {
    const previousTz = process.env.TZ;
    process.env.TZ = "Pacific/Auckland";
    try {
      const user = userEvent.setup();
      render(<Harness preConfig={preConfig({ dateIso: "2026-12-20" })} />);
      const body = await confirm(user);
      expect(body.paid_on).toBe("2026-12-20");
    } finally {
      if (previousTz === undefined) delete process.env.TZ; else process.env.TZ = previousTz;
    }
  });

  it("desligado: não manda paid_on", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(await screen.findByRole("switch", { name: "Já paguei" }));
    const body = await confirm(user);
    expect(body.paid_on).toBeUndefined();
  });
});

describe("NovaTransacaoModal — subtexto (F-L3) e aviso (F-L4, §2.6)", () => {
  it("T22, data 13/12: subtexto com o dia da organização e o aviso, com os quatro valores", async () => {
    render(<Harness />);
    const subtext = await screen.findByText("Entra no saldo em 13/12 (dia da organização).");
    expect(subtext).toHaveAttribute("data-spec", "2.6.subtexto");
    const hint = await screen.findByTestId("org-day-hint");
    expect(hint).toHaveTextContent(HINT_13_12);
    expect(hint).toHaveAttribute("data-spec", "2.6.aviso");
  });

  it("painel do computador: o aviso fica fora da coluna da Data, na linha inteira abaixo de Categoria | Data", async () => {
    render(<Harness />);
    const hint = await screen.findByTestId("org-day-hint");
    const dateColumn = document.getElementById("nova-tx-date-desktop").closest("div[style*='uppercase']")?.parentElement
      ?? document.getElementById("nova-tx-date-desktop").parentElement.parentElement;
    const row = dateColumn.parentElement;
    expect(dateColumn.contains(hint)).toBe(false);
    expect(row.contains(hint)).toBe(false);
    expect(row.nextElementSibling).toBe(hint);
  });

  it("T08: usuário e organização no mesmo dia: 'agora' e nenhum aviso", async () => {
    vi.setSystemTime(T08);
    render(<Harness organization={org()} user={{ id: 1, timezone: "America/Sao_Paulo" }} preConfig={preConfig({ dateIso: "2026-12-12" })} />);
    expect(await screen.findByText("Entra no saldo da conta agora.")).toBeInTheDocument();
    expect(screen.queryByTestId("org-day-hint")).toBeNull();
  });

  it("data 20/12 (futura): subtexto com o dia, sem aviso (a data passa do hoje do usuário)", async () => {
    render(<Harness preConfig={preConfig({ dateIso: "2026-12-20" })} />);
    expect(await screen.findByText("Entra no saldo em 20/12 (dia da organização).")).toBeInTheDocument();
    expect(screen.queryByTestId("org-day-hint")).toBeNull();
  });

  it("desligado: sem aviso e o subtexto antigo de 'ainda não'", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(await screen.findByRole("switch", { name: "Já paguei" }));
    expect(screen.queryByTestId("org-day-hint")).toBeNull();
    expect(screen.queryByText(/^Entra no saldo/)).toBeNull();
  });

  it("organização sem 'today' (ainda não chegou): subtexto neutro e nenhum aviso, nunca 'agora'", async () => {
    vi.mocked(getOrganization).mockReturnValue(new Promise(() => {}));
    render(<Harness organization={null} />);
    expect(await screen.findByText("Entra no saldo no dia 13/12.")).toBeInTheDocument();
    expect(screen.queryByText("Entra no saldo da conta agora.")).toBeNull();
    expect(screen.queryByTestId("org-day-hint")).toBeNull();
  });

  it("trocar a organização com a leitura da anterior ainda em voo: a resposta atrasada dela não vira aviso", async () => {
    let lateOrg1;
    let resolveOrg2;
    vi.mocked(getOrganization).mockImplementation((id) => new Promise((resolve) => {
      if (id === "org-1") lateOrg1 = resolve;
      else resolveOrg2 = resolve;
    }));
    const { rerender } = render(<Harness organization={null} />);
    expect(await screen.findByText("Entra no saldo no dia 13/12.")).toBeInTheDocument();
    rerender(<Harness organizationId="org-2" organization={null} />);
    await act(async () => { lateOrg1(org()); }); // org-1 diria "12/12": o aviso apareceria se a resposta entrasse
    expect(screen.queryByTestId("org-day-hint")).toBeNull();
    expect(screen.getByText("Entra no saldo no dia 13/12.")).toBeInTheDocument();
    await act(async () => { resolveOrg2(org({ id: "org-2", today: "2026-12-13" })); });
    expect(await screen.findByText("Entra no saldo da conta agora.")).toBeInTheDocument();
    expect(screen.queryByTestId("org-day-hint")).toBeNull();
  });
});

describe("NovaTransacaoModal — o reenvio protegido não depende da hora (paid_on é estável)", () => {
  it("erro de rede ambíguo, 6 s depois reenvia: mesmo paid_on, mesma Idempotency-Key, sem faixa de confirmação", async () => {
    noteIdempotencySupport();
    let failing = true;
    apiClient.post.mockImplementation((url, body) => {
      if (url !== "/transactions") return Promise.resolve({ data: {}, headers: {} });
      if (failing) return Promise.reject(Object.assign(new Error("Network Error"), { isAxiosError: true, code: "ERR_NETWORK", request: {} }));
      return Promise.resolve({ data: { id: 7, ...body }, headers: { "Idempotent-Replay": "false" } });
    });
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(await screen.findByRole("button", { name: /Revisar despesa/i }));
    await user.click(await screen.findByRole("button", { name: /Confirmar despesa/i }));
    const retry = await screen.findByRole("button", { name: "Tentar novamente" }, { timeout: 8000 });
    const failedCount = txPosts().length;
    const first = txPosts()[0];

    vi.setSystemTime(new Date(T22.getTime() + 6000));
    failing = false;
    await user.click(retry);

    await waitFor(() => expect(txPosts().length).toBe(failedCount + 1));
    expect(screen.queryByText(/Confira seu extrato antes de continuar/i)).toBeNull();
    const resend = txPosts()[failedCount];
    expect(resend[1].paid_on).toBe("2026-12-13");
    expect(resend[1]).toEqual(first[1]);
    expect(resend[2].headers["Idempotency-Key"]).toBe(first[2].headers["Idempotency-Key"]);
    expect(await screen.findByText("Despesa registrada!")).toBeInTheDocument();
  });

  it("hoje → outro dia → hoje depois de falha ambígua: o reenvio de hoje reaproveita a chave original", async () => {
    noteIdempotencySupport();
    let failing = true;
    apiClient.post.mockImplementation((url, body) => {
      if (url !== "/transactions") return Promise.resolve({ data: {}, headers: {} });
      if (failing) return Promise.reject(Object.assign(new Error("Network Error"), { isAxiosError: true, code: "ERR_NETWORK", request: {} }));
      return Promise.resolve({ data: { id: 8, ...body }, headers: { "Idempotent-Replay": "false" } });
    });
    const user = userEvent.setup();
    render(<Harness preConfig={preConfig({ dateIso: "2026-12-10" })} />);
    await user.click(await screen.findByRole("button", { name: /Revisar despesa/i }));
    await user.click(await screen.findByRole("button", { name: /Confirmar despesa/i }));
    await screen.findByRole("button", { name: "Tentar novamente" }, { timeout: 8000 });
    const first = txPosts()[0];
    const sentBefore = txPosts().length;

    const setDate = async (day) => {
      await user.click(screen.getByRole("button", { name: /^Editar$/i }));
      await user.click(document.getElementById("nova-tx-date-desktop"));
      const calendar = await screen.findByRole("dialog", { name: "Calendário" });
      await user.click(within(calendar).getByRole("button", { name: String(day) }));
      await user.click(await screen.findByRole("button", { name: /Revisar despesa/i }));
    };

    await setDate(9);
    await user.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    await user.click(await screen.findByRole("button", { name: "Registrar assim mesmo" }));
    await waitFor(() => expect(txPosts().length).toBeGreaterThan(sentBefore));
    await screen.findByRole("button", { name: "Tentar novamente" }, { timeout: 8000 });
    expect(txPosts()[txPosts().length - 1][1].paid_on).toBe("2026-12-09");
    const sentAfterOther = txPosts().length;

    await setDate(10);
    failing = false;
    await user.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(txPosts().length).toBe(sentAfterOther + 1));
    expect(screen.queryByText(/Confira seu extrato antes de continuar/i)).toBeNull();
    const resend = txPosts()[sentAfterOther];
    expect(resend[1]).toEqual(first[1]);
    expect(resend[2].headers["Idempotency-Key"]).toBe(first[2].headers["Idempotency-Key"]);
  });
});

describe("NovaTransacaoModal — Já paguei só vale ao criar um lançamento avulso", () => {
  it("editando: sem aviso e sem subtexto novo, mesmo com o interruptor ligado", async () => {
    render(<Harness preConfig={preConfig({ editingTransactionId: 42 })} />);
    expect(await screen.findByRole("switch", { name: "Já paguei" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByTestId("org-day-hint")).toBeNull();
    expect(screen.queryByText(/^Entra no saldo/)).toBeNull();
  });

  it("recorrência: sem aviso e sem subtexto novo", async () => {
    render(<Harness novaRecorrencia preConfig={preConfig({ recorre: true })} />);
    await screen.findByRole("switch", { name: "Já paguei" });
    expect(screen.queryByTestId("org-day-hint")).toBeNull();
    expect(screen.queryByText(/^Entra no saldo/)).toBeNull();
  });
});

describe("NovaTransacaoModal — data sugerida acompanha o hoje do usuário até a pessoa escolher", () => {
  const dateField = () => document.getElementById("nova-tx-date-desktop");

  it("o fuso do usuário chega depois de abrir: a data sugerida passa de 12/12 para 13/12", async () => {
    const { rerender } = render(<Harness user={{ id: 1, timezone: "America/Sao_Paulo" }} />);
    await waitFor(() => expect(dateField()).toHaveTextContent("12/12/2026"));
    rerender(<Harness user={TOKYO_USER} />);
    await waitFor(() => expect(dateField()).toHaveTextContent("13/12/2026"));
  });

  it("a pessoa já escolheu a data: o hoje do usuário que muda depois não a sobrescreve", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness user={{ id: 1, timezone: "America/Sao_Paulo" }} />);
    await waitFor(() => expect(dateField()).toHaveTextContent("12/12/2026"));
    await user.click(dateField());
    const calendar = await screen.findByRole("dialog", { name: "Calendário" });
    await user.click(within(calendar).getByRole("button", { name: "10" }));
    await waitFor(() => expect(dateField()).toHaveTextContent("10/12/2026"));
    rerender(<Harness user={TOKYO_USER} />);
    await Promise.resolve();
    expect(dateField()).toHaveTextContent("10/12/2026");
  });
});

describe("NovaTransacaoModal — cartão do ritmo sem o hoje da organização", () => {
  const PREVIEW = {
    category: { spent_after: "120", spent_before: "60", budget_amount: null, usage_percent_after: null, remaining_after: null, tag_name: "Alimentação" },
    budgets_summary: { total_remaining_after: "0" }, month_projection: null,
  };

  it("carregando: o cartão diz Carregando…, nunca 'Sem dados'", async () => {
    impactState.preview = PREVIEW;
    impactState.orgTodayStatus = "loading";
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(await screen.findByText("Ver detalhes"));
    expect(await screen.findAllByText("Carregando…")).not.toHaveLength(0);
    expect(screen.queryByText("Sem dados para estimar o ritmo")).toBeNull();
  });

  it("leitura da organização falhou: o cartão diz que não carregou o dia", async () => {
    impactState.preview = PREVIEW;
    impactState.orgTodayStatus = "error";
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(await screen.findByText("Ver detalhes"));
    expect(await screen.findAllByText("Não foi possível carregar o dia da organização.")).not.toHaveLength(0);
    expect(screen.queryByText("Sem dados para estimar o ritmo")).toBeNull();
  });
});
