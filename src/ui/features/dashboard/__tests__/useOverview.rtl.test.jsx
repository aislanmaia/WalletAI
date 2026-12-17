/** @vitest-environment jsdom */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../api/overview", () => ({ getOverview: vi.fn() }));

import { getOverview } from "../../../../api/overview";
import { BUDGETS_CHANGED_EVENT } from "../../../../api/budgets";
import { emitCreditCardCreated } from "../../../../api/creditCardEvents";
import { clearDashboardCache, clearDashboardMemory } from "../dashboardCache.js";
import { readOverviewCache } from "../overviewCache.js";
import { useOverview } from "../useOverview.js";

const ORG_A = "org-a";
const ORG_B = "org-b";
const DEC = { dateStart: "2026-12-01", dateEnd: "2026-12-31" };
const NOV = { dateStart: "2026-11-01", dateEnd: "2026-11-30" };

/** Resposta de mentira: `tag` diz de onde veio, para o teste saber QUAL resposta está em tela. */
const resp = (org, tag, over = {}) => ({
  organization_id: org,
  period: { start: "2026-12-01", end: "2026-12-31" },
  totals: { tag },
  balance: { tag },
  budgets: { tag },
  section_errors: [],
  ...over,
});
const withError = (r, section) => ({ ...r, [section]: null, section_errors: [{ section, code: "piece_failed", field: null, inputs: [] }] });

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Hook com registro de TODOS os renders: nada de outra organização pode aparecer em nenhum deles. */
function mount(initial) {
  const renders = [];
  const view = renderHook(
    (props) => {
      const r = useOverview(props);
      renders.push(r);
      return r;
    },
    { initialProps: { organizationId: ORG_A, ...DEC, recentLimit: 4, upcomingDays: 14, ...initial } },
  );
  return { ...view, renders };
}

afterEach(() => cleanup());

beforeEach(() => {
  vi.mocked(getOverview).mockReset();
  clearDashboardCache();
});

describe("useOverview — primeira visita e revisita", () => {
  it("1ª visita: carrega (isLoading) e depois entrega o dado", async () => {
    const d = deferred();
    getOverview.mockReturnValue(d.promise);
    const { result } = mount();
    expect(result.current.isLoading).toBe(true);
    expect(result.current.data).toBeNull();
    await act(async () => d.resolve(resp(ORG_A, "v1")));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.data.totals.tag).toBe("v1");
    expect(getOverview).toHaveBeenCalledTimes(1);
    expect(getOverview.mock.calls[0][0]).toMatchObject({ organizationId: ORG_A, ...DEC, recentLimit: 4, upcomingDays: 14 });
  });

  it("revisita: no PRIMEIRO render já há dado, sem isLoading; revalida por trás (isRefreshing) e troca pelo novo", async () => {
    getOverview.mockResolvedValueOnce(resp(ORG_A, "v1"));
    const first = mount();
    await waitFor(() => expect(first.result.current.data?.totals.tag).toBe("v1"));
    first.unmount();

    const d = deferred();
    getOverview.mockReturnValueOnce(d.promise);
    const second = mount();
    expect(second.renders[0].data.totals.tag).toBe("v1");
    expect(second.renders[0].isLoading).toBe(false);
    expect(second.renders.some((r) => r.isLoading)).toBe(false);
    expect(second.result.current.isRefreshing).toBe(true);
    expect(getOverview).toHaveBeenCalledTimes(2);

    await act(async () => d.resolve(resp(ORG_A, "v2")));
    expect(second.result.current.data.totals.tag).toBe("v2");
    expect(second.result.current.isRefreshing).toBe(false);
  });
});

describe("useOverview — resposta degradada", () => {
  it("com section_errors: aparece na tela, mas NÃO é guardada como a atual", async () => {
    const degradada = withError(resp(ORG_A, "d"), "totals");
    getOverview.mockResolvedValueOnce(degradada);
    const first = mount();
    await waitFor(() => expect(first.result.current.data).not.toBeNull());
    expect(first.result.current.data.section_errors).toHaveLength(1);
    expect(readOverviewCache(`${ORG_A}|${DEC.dateStart}|${DEC.dateEnd}||4|14`)).toBeNull();
    first.unmount();

    const d = deferred();
    getOverview.mockReturnValueOnce(d.promise);
    const second = mount();
    // Sem guardado: volta ao esqueleto, em vez de mostrar o erro velho como se fosse o dado atual.
    expect(second.renders[0].data).toBeNull();
    expect(second.renders[0].isLoading).toBe(true);
    await act(async () => d.resolve(resp(ORG_A, "ok")));
  });

  it("uma resposta completa depois da degradada passa a ser guardada", async () => {
    getOverview.mockResolvedValueOnce(withError(resp(ORG_A, "d"), "totals"));
    const first = mount();
    await waitFor(() => expect(first.result.current.data).not.toBeNull());
    getOverview.mockResolvedValueOnce(resp(ORG_A, "ok"));
    await act(async () => first.result.current.retry());
    await waitFor(() => expect(first.result.current.data.totals.tag).toBe("ok"));
    expect(readOverviewCache(`${ORG_A}|${DEC.dateStart}|${DEC.dateEnd}||4|14`).totals.tag).toBe("ok");
  });
});

describe("useOverview — retrySection", () => {
  it("pede só a seção e junta SÓ essa chave; o resto da resposta fica como estava", async () => {
    const quebrada = withError(resp(ORG_A, "full"), "totals");
    getOverview.mockResolvedValueOnce(quebrada);
    const { result } = mount();
    await waitFor(() => expect(result.current.data).not.toBeNull());

    // A parcial vem com outros campos que NÃO podem sobrescrever o todo.
    getOverview.mockResolvedValueOnce({
      organization_id: ORG_A,
      period: { start: "PARCIAL" },
      totals: { tag: "refeito" },
      section_errors: [],
    });
    await act(async () => result.current.retrySection("totals"));

    // `totals` leva junto o que o servidor deriva dela por dentro (`pace`, `assessment`, `alerts`).
    expect(getOverview.mock.calls[1][0]).toMatchObject({ organizationId: ORG_A, ...DEC, sections: ["totals", "pace", "assessment", "alerts"] });
    const data = result.current.data;
    expect(data.totals).toEqual({ tag: "refeito" });
    expect(data.balance).toEqual({ tag: "full" });
    expect(data.budgets).toEqual({ tag: "full" });
    expect(data.period).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(data.section_errors).toEqual([]);
  });

  it("fechou a lista de erros: a resposta completa vira a guardada; a parcial nunca vai sozinha ao cache", async () => {
    getOverview.mockResolvedValueOnce(withError(resp(ORG_A, "full"), "totals"));
    const { result } = mount();
    await waitFor(() => expect(result.current.data).not.toBeNull());
    getOverview.mockResolvedValueOnce({ organization_id: ORG_A, period: {}, totals: { tag: "refeito" }, section_errors: [] });
    await act(async () => result.current.retrySection("totals"));
    const guardado = readOverviewCache(`${ORG_A}|${DEC.dateStart}|${DEC.dateEnd}||4|14`);
    expect(guardado.totals.tag).toBe("refeito");
    expect(guardado.balance.tag).toBe("full");
  });

  it("a seção falhou de novo: o erro dela fica, os outros erros também, e nada é guardado", async () => {
    const dois = {
      ...resp(ORG_A, "full"),
      totals: null,
      pace: null,
      section_errors: [
        { section: "totals", code: "piece_failed", field: null, inputs: [] },
        { section: "pace", code: "piece_failed", field: null, inputs: [] },
      ],
    };
    getOverview.mockResolvedValueOnce(dois);
    const { result } = mount();
    await waitFor(() => expect(result.current.data).not.toBeNull());
    getOverview.mockResolvedValueOnce({
      organization_id: ORG_A,
      period: {},
      totals: null,
      pace: null,
      section_errors: [
        { section: "totals", code: "input_unavailable", field: null, inputs: ["period_summary"] },
        { section: "pace", code: "piece_failed", field: null, inputs: ["totals"] },
      ],
    });
    await act(async () => result.current.retrySection("totals"));
    expect(result.current.data.section_errors.map((e) => `${e.section}:${e.code}`).sort()).toEqual([
      "pace:piece_failed",
      "totals:input_unavailable",
    ]);
    expect(readOverviewCache(`${ORG_A}|${DEC.dateStart}|${DEC.dateEnd}||4|14`)).toBeNull();
  });

  it("enquanto volta, retryingSection diz qual seção está sendo refeita", async () => {
    getOverview.mockResolvedValueOnce(withError(resp(ORG_A, "full"), "totals"));
    const { result } = mount();
    await waitFor(() => expect(result.current.data).not.toBeNull());
    const d = deferred();
    getOverview.mockReturnValueOnce(d.promise);
    let p;
    act(() => {
      p = result.current.retrySection("totals");
    });
    expect(result.current.retryingSection).toBe("totals");
    await act(async () => {
      d.resolve({ organization_id: ORG_A, period: {}, totals: { tag: "x" }, section_errors: [] });
      await p;
    });
    expect(result.current.retryingSection).toBeNull();
  });
});

describe("useOverview — gatilhos de nova leitura", () => {
  async function ready() {
    getOverview.mockResolvedValue(resp(ORG_A, "v"));
    const view = mount({ refreshToken: 0 });
    await waitFor(() => expect(view.result.current.data).not.toBeNull());
    expect(getOverview).toHaveBeenCalledTimes(1);
    return view;
  }

  it("refreshToken novo relê, mantendo o dado em tela (isRefreshing, sem esqueleto)", async () => {
    const view = await ready();
    const d = deferred();
    getOverview.mockReturnValueOnce(d.promise);
    view.rerender({ organizationId: ORG_A, ...DEC, recentLimit: 4, upcomingDays: 14, refreshToken: 1 });
    expect(getOverview).toHaveBeenCalledTimes(2);
    expect(view.result.current.data).not.toBeNull();
    expect(view.result.current.isLoading).toBe(false);
    expect(view.result.current.isRefreshing).toBe(true);
    await act(async () => d.resolve(resp(ORG_A, "novo")));
    expect(view.result.current.data.totals.tag).toBe("novo");
  });

  it("o mesmo refreshToken não relê", async () => {
    const view = await ready();
    view.rerender({ organizationId: ORG_A, ...DEC, recentLimit: 4, upcomingDays: 14, refreshToken: 0 });
    expect(getOverview).toHaveBeenCalledTimes(1);
  });

  it("orçamento alterado (BUDGETS_CHANGED_EVENT) relê", async () => {
    await ready();
    await act(async () => {
      window.dispatchEvent(new Event(BUDGETS_CHANGED_EVENT));
    });
    expect(getOverview).toHaveBeenCalledTimes(2);
  });

  it("cartão criado na organização em tela relê; em outra organização, não", async () => {
    await ready();
    await act(async () => emitCreditCardCreated(ORG_B));
    expect(getOverview).toHaveBeenCalledTimes(1);
    await act(async () => emitCreditCardCreated(ORG_A));
    expect(getOverview).toHaveBeenCalledTimes(2);
  });

  it("cartão criado com a tela desmontada derruba o guardado (volta ao esqueleto, não ao 'sem cartão' velho)", async () => {
    const view = await ready();
    view.unmount();
    emitCreditCardCreated(ORG_A);
    getOverview.mockReturnValueOnce(new Promise(() => {}));
    const again = mount();
    expect(again.renders[0].data).toBeNull();
  });

  it("retry() relê e limpa o erro da chamada inteira", async () => {
    getOverview.mockRejectedValueOnce(new Error("boom"));
    const { result } = mount();
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.data).toBeNull();
    expect(result.current.isLoading).toBe(false);
    getOverview.mockResolvedValueOnce(resp(ORG_A, "ok"));
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.data?.totals.tag).toBe("ok"));
    expect(result.current.error).toBeNull();
  });

  it("depois de desmontar, evento de orçamento e de cartão não leem mais", async () => {
    const view = await ready();
    view.unmount();
    window.dispatchEvent(new Event(BUDGETS_CHANGED_EVENT));
    emitCreditCardCreated(ORG_A);
    expect(getOverview).toHaveBeenCalledTimes(1);
  });
});

describe("useOverview — troca de período", () => {
  it("o dado anterior fica na tela (isPlaceholder + isRefreshing) até o novo chegar", async () => {
    getOverview.mockResolvedValueOnce(resp(ORG_A, "dez"));
    const view = mount();
    await waitFor(() => expect(view.result.current.data?.totals.tag).toBe("dez"));
    expect(view.result.current.isPlaceholder).toBe(false);

    const d = deferred();
    getOverview.mockReturnValueOnce(d.promise);
    view.rerender({ organizationId: ORG_A, ...NOV, recentLimit: 4, upcomingDays: 14 });
    expect(view.result.current.data.totals.tag).toBe("dez");
    expect(view.result.current.isLoading).toBe(false);
    expect(view.result.current.isPlaceholder).toBe(true);
    expect(view.result.current.isRefreshing).toBe(true);
    expect(view.renders.every((r) => !r.isLoading || r.data == null)).toBe(true);

    await act(async () => d.resolve(resp(ORG_A, "nov")));
    expect(view.result.current.data.totals.tag).toBe("nov");
    expect(view.result.current.isPlaceholder).toBe(false);
    expect(view.result.current.isRefreshing).toBe(false);
  });

  it("voltar a um período já visto mostra o guardado na hora", async () => {
    getOverview.mockResolvedValueOnce(resp(ORG_A, "dez"));
    const view = mount();
    await waitFor(() => expect(view.result.current.data?.totals.tag).toBe("dez"));
    getOverview.mockResolvedValueOnce(resp(ORG_A, "nov"));
    view.rerender({ organizationId: ORG_A, ...NOV, recentLimit: 4, upcomingDays: 14 });
    await waitFor(() => expect(view.result.current.data?.totals.tag).toBe("nov"));
    getOverview.mockReturnValueOnce(new Promise(() => {}));
    view.rerender({ organizationId: ORG_A, ...DEC, recentLimit: 4, upcomingDays: 14 });
    expect(view.result.current.data.totals.tag).toBe("dez");
    expect(view.result.current.isPlaceholder).toBe(false);
    expect(view.result.current.isLoading).toBe(false);
  });

  it("resposta atrasada do período antigo não pousa por cima do novo", async () => {
    const velho = deferred();
    const novo = deferred();
    getOverview.mockReturnValueOnce(velho.promise).mockReturnValueOnce(novo.promise);
    const view = mount();
    view.rerender({ organizationId: ORG_A, ...NOV, recentLimit: 4, upcomingDays: 14 });
    await act(async () => novo.resolve(resp(ORG_A, "nov")));
    await act(async () => velho.resolve(resp(ORG_A, "dez-atrasada")));
    expect(view.result.current.data.totals.tag).toBe("nov");
  });
});

describe("useOverview — isolamento entre organizações", () => {
  it("trocar de organização nunca mostra o dado da outra, em nenhum render", async () => {
    getOverview.mockResolvedValueOnce(resp(ORG_A, "a"));
    const view = mount();
    await waitFor(() => expect(view.result.current.data?.totals.tag).toBe("a"));

    const d = deferred();
    getOverview.mockReturnValueOnce(d.promise);
    const mark = view.renders.length;
    view.rerender({ organizationId: ORG_B, ...DEC, recentLimit: 4, upcomingDays: 14 });
    expect(view.result.current.data).toBeNull();
    expect(view.result.current.isLoading).toBe(true);
    await act(async () => d.resolve(resp(ORG_B, "b")));
    expect(view.result.current.data.totals.tag).toBe("b");

    const depoisDaTroca = view.renders.slice(mark);
    expect(depoisDaTroca.length).toBeGreaterThan(0);
    expect(depoisDaTroca.every((r) => r.data == null || r.data.organization_id === ORG_B)).toBe(true);
  });

  it("o guardado de A não aparece para B (mesmo período) e vice-versa", async () => {
    getOverview.mockResolvedValueOnce(resp(ORG_A, "a"));
    const a = mount();
    await waitFor(() => expect(a.result.current.data?.totals.tag).toBe("a"));
    a.unmount();
    getOverview.mockReturnValueOnce(new Promise(() => {}));
    const b = mount({ organizationId: ORG_B });
    expect(b.renders[0].data).toBeNull();
    expect(b.renders[0].isLoading).toBe(true);
  });

  it("resposta atrasada da organização antiga não aparece depois da troca", async () => {
    const velha = deferred();
    const nova = deferred();
    getOverview.mockReturnValueOnce(velha.promise).mockReturnValueOnce(nova.promise);
    const view = mount();
    view.rerender({ organizationId: ORG_B, ...DEC, recentLimit: 4, upcomingDays: 14 });
    await act(async () => velha.resolve(resp(ORG_A, "a-atrasada")));
    expect(view.result.current.data).toBeNull();
    await act(async () => nova.resolve(resp(ORG_B, "b")));
    expect(view.result.current.data.totals.tag).toBe("b");
    expect(view.renders.some((r) => r.data?.organization_id === ORG_A)).toBe(false);
  });
});

describe("useOverview — limpeza (logout, troca de conta em exibição)", () => {
  it("clearDashboardCache (logout) apaga o guardado", async () => {
    getOverview.mockResolvedValueOnce(resp(ORG_A, "a"));
    const first = mount();
    await waitFor(() => expect(first.result.current.data).not.toBeNull());
    first.unmount();
    clearDashboardCache();
    getOverview.mockReturnValueOnce(new Promise(() => {}));
    const second = mount();
    expect(second.renders[0].data).toBeNull();
    expect(second.renders[0].isLoading).toBe(true);
  });

  it("clearDashboardMemory (visão do cliente) também apaga", async () => {
    getOverview.mockResolvedValueOnce(resp(ORG_A, "a"));
    const first = mount();
    await waitFor(() => expect(first.result.current.data).not.toBeNull());
    first.unmount();
    clearDashboardMemory();
    getOverview.mockReturnValueOnce(new Promise(() => {}));
    expect(mount().renders[0].data).toBeNull();
  });

  it("resposta que estava no ar durante o logout não repovoa o cache", async () => {
    const d = deferred();
    getOverview.mockReturnValueOnce(d.promise);
    const first = mount();
    clearDashboardCache();
    await act(async () => d.resolve(resp(ORG_A, "tarde")));
    first.unmount();
    getOverview.mockReturnValueOnce(new Promise(() => {}));
    expect(mount().renders[0].data).toBeNull();
  });
});

describe("useOverview — desligado", () => {
  it("sem organização ou período não lê nada e não tem dado", () => {
    const view = mount({ organizationId: null });
    expect(getOverview).not.toHaveBeenCalled();
    expect(view.result.current.data).toBeNull();
    expect(view.result.current.isLoading).toBe(false);
  });
});

describe("useOverview — corridas entre leituras (revisão)", () => {
  const K = `${ORG_A}|${DEC.dateStart}|${DEC.dateEnd}||4|14`;
  const props = (over = {}) => ({ organizationId: ORG_A, ...DEC, recentLimit: 4, upcomingDays: 14, ...over });
  const secErr = (section) => ({ section, code: "piece_failed", field: null, inputs: [] });

  it("tentar de novo uma seção que falha DEPOIS de uma leitura completa nova não apaga o dado válido", async () => {
    getOverview.mockResolvedValueOnce(withError(resp(ORG_A, "full"), "totals"));
    const view = mount({ refreshToken: 0 });
    await waitFor(() => expect(view.result.current.data).not.toBeNull());
    const r = deferred();
    const l = deferred();
    getOverview.mockReturnValueOnce(r.promise).mockReturnValueOnce(l.promise);
    let p;
    act(() => {
      p = view.result.current.retrySection("totals");
    });
    view.rerender(props({ refreshToken: 1 }));
    await act(async () => l.resolve(resp(ORG_A, "fresh")));
    expect(view.result.current.data.totals.tag).toBe("fresh");
    await act(async () => {
      r.resolve({ organization_id: ORG_A, period: {}, totals: null, section_errors: [secErr("totals")] });
      await p;
    });
    expect(view.result.current.data.totals).toEqual({ tag: "fresh" });
    expect(view.result.current.data.section_errors).toEqual([]);
  });

  it("tentar de novo que volta com sucesso velho não sobrescreve nem vai ao cache por cima da leitura completa mais nova", async () => {
    getOverview.mockResolvedValueOnce(withError(resp(ORG_A, "full"), "totals"));
    const view = mount({ refreshToken: 0 });
    await waitFor(() => expect(view.result.current.data).not.toBeNull());
    const r = deferred();
    const l = deferred();
    getOverview.mockReturnValueOnce(r.promise).mockReturnValueOnce(l.promise);
    let p;
    act(() => {
      p = view.result.current.retrySection("totals");
    });
    view.rerender(props({ refreshToken: 1 }));
    await act(async () => l.resolve(resp(ORG_A, "fresh-after-save")));
    await act(async () => {
      r.resolve({ organization_id: ORG_A, period: {}, totals: { tag: "before-save" }, section_errors: [] });
      await p;
    });
    expect(view.result.current.data.totals.tag).toBe("fresh-after-save");
    expect(readOverviewCache(K).totals.tag).toBe("fresh-after-save");
  });

  it("leitura completa começada DEPOIS do tentar de novo vence, mesmo se o tentar de novo chegar por último", async () => {
    getOverview.mockResolvedValueOnce(withError(resp(ORG_A, "full"), "totals"));
    const view = mount();
    await waitFor(() => expect(view.result.current.data).not.toBeNull());
    const r = deferred();
    getOverview.mockReturnValueOnce(r.promise);
    let p;
    act(() => {
      p = view.result.current.retrySection("totals");
    });
    getOverview.mockResolvedValueOnce(resp(ORG_A, "novo"));
    await act(async () => view.result.current.retry());
    await act(async () => {
      r.resolve({ organization_id: ORG_A, period: {}, totals: { tag: "velho" }, section_errors: [] });
      await p;
    });
    expect(view.result.current.data.totals.tag).toBe("novo");
  });

  it("duas respostas da mesma chave fora de ordem: a mais velha, chegando por último, não desatualiza o cache", async () => {
    const a = deferred();
    const b = deferred();
    getOverview.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    const view = mount({ refreshToken: 0 });
    view.rerender(props({ refreshToken: 1 }));
    await act(async () => b.resolve(resp(ORG_A, "new")));
    await act(async () => a.resolve(resp(ORG_A, "old")));
    expect(view.result.current.data.totals.tag).toBe("new");
    expect(readOverviewCache(K).totals.tag).toBe("new");
  });

  it("troca de período + falha da chamada inteira: sem dado (o período anterior não fica como se fosse o atual) e com erro", async () => {
    getOverview.mockResolvedValueOnce(resp(ORG_A, "dez"));
    const view = mount();
    await waitFor(() => expect(view.result.current.data).not.toBeNull());
    getOverview.mockRejectedValueOnce(new Error("boom"));
    view.rerender(props(NOV));
    await waitFor(() => expect(view.result.current.error).toBeTruthy());
    expect(view.result.current).toMatchObject({ data: null, isPlaceholder: false, isLoading: false, isRefreshing: false });
  });

  it("depois do erro, tentar de novo com sucesso volta a mostrar o dado do período", async () => {
    getOverview.mockResolvedValueOnce(resp(ORG_A, "dez"));
    const view = mount();
    await waitFor(() => expect(view.result.current.data).not.toBeNull());
    getOverview.mockRejectedValueOnce(new Error("boom"));
    view.rerender(props(NOV));
    await waitFor(() => expect(view.result.current.error).toBeTruthy());
    getOverview.mockResolvedValueOnce(resp(ORG_A, "nov"));
    await act(async () => view.result.current.retry());
    await waitFor(() => expect(view.result.current.data?.totals.tag).toBe("nov"));
    expect(view.result.current.error).toBeNull();
  });

  it("retryingSection não atravessa a troca de organização", async () => {
    getOverview.mockResolvedValueOnce(withError(resp(ORG_A, "a"), "totals"));
    const view = mount();
    await waitFor(() => expect(view.result.current.data).not.toBeNull());
    getOverview.mockReturnValueOnce(new Promise(() => {})).mockReturnValueOnce(new Promise(() => {}));
    act(() => {
      view.result.current.retrySection("totals");
    });
    expect(view.result.current.retryingSection).toBe("totals");
    view.rerender(props({ organizationId: ORG_B }));
    expect(view.result.current.retryingSection).toBeNull();
  });
});

describe("cache writes are ordered across hook instances", () => {
  const K = `${ORG_A}|${DEC.dateStart}|${DEC.dateEnd}||4|14`;
  it("an old request of an unmounted instance landing last does not overwrite the newer cached response", async () => {
    const a = deferred(); const b = deferred();
    getOverview.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    const first = mount();
    first.unmount();
    const second = mount();
    await act(async () => b.resolve(resp(ORG_A, "new")));
    await act(async () => a.resolve(resp(ORG_A, "old")));
    expect(second.result.current.data.totals.tag).toBe("new");
    expect(readOverviewCache(K).totals.tag).toBe("new");
  });
  it("an older request of another mounted instance landing last does not overwrite the newer cached response", async () => {
    const a = deferred(); const b = deferred();
    getOverview.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    mount();
    mount();
    await act(async () => b.resolve(resp(ORG_A, "new")));
    await act(async () => a.resolve(resp(ORG_A, "old")));
    expect(readOverviewCache(K).totals.tag).toBe("new");
  });
});

describe("the org day turning (finding 1)", () => {
  const ctx = { currency: "BRL", refreshToken: 0 };
  const props = (over = {}) => ({ organizationId: ORG_A, ...DEC, recentLimit: 4, upcomingDays: 14, ...over });
  it("a new call is made when the day changes with the same period, and the old data is dimmed meanwhile", async () => {
    getOverview.mockResolvedValueOnce(resp(ORG_A, "d14"));
    const view = mount({ ...ctx, day: "2026-12-14" });
    await waitFor(() => expect(view.result.current.data?.totals.tag).toBe("d14"));
    const next = deferred();
    getOverview.mockReturnValueOnce(next.promise);
    view.rerender(props({ ...ctx, day: "2026-12-15" }));
    await waitFor(() => expect(getOverview).toHaveBeenCalledTimes(2));
    // Enquanto o dia novo carrega, o dado de ontem fica, mas não vale como atual.
    expect(view.result.current.data.totals.tag).toBe("d14");
    expect(view.result.current.isPlaceholder).toBe(true);
    await act(async () => next.resolve(resp(ORG_A, "d15")));
    expect(view.result.current.data.totals.tag).toBe("d15");
    expect(view.result.current.isPlaceholder).toBe(false);
  });

  it("a response answered after the day turned is cached with the context of the REQUEST, not of its arrival", async () => {
    const slow = deferred();
    getOverview.mockReturnValueOnce(slow.promise);
    const view = mount({ ...ctx, day: "2026-12-14" });
    // O dia vira; o novo pedido fica pendente. A resposta velha chega depois.
    getOverview.mockReturnValueOnce(new Promise(() => {}));
    view.rerender(props({ ...ctx, day: "2026-12-15" }));
    await act(async () => slow.resolve(resp(ORG_A, "old-day")));
    view.unmount();
    // Nova visita no dia 15: a entrada de ontem nunca pode aparecer como atual.
    getOverview.mockReturnValueOnce(new Promise(() => {}));
    const again = mount({ ...ctx, day: "2026-12-15" });
    expect(again.result.current.data).toBeNull();
  });

  it("a response answered after the base currency changed is cached as stale (dimmed), not as current", async () => {
    const slow = deferred();
    getOverview.mockReturnValueOnce(slow.promise);
    const view = mount({ ...ctx, currency: "BRL", day: "2026-12-15" });
    view.rerender(props({ ...ctx, currency: "USD", day: "2026-12-15" }));
    await act(async () => slow.resolve(resp(ORG_A, "brl")));
    view.unmount();
    getOverview.mockReturnValueOnce(new Promise(() => {}));
    const again = mount({ ...ctx, currency: "USD", day: "2026-12-15" });
    expect(again.result.current.data?.totals.tag).toBe("brl");
    expect(again.result.current.isPlaceholder).toBe(true);
  });
});

describe("a response that arrives stale reloads once (round 2)", () => {
  const props = (over = {}) => ({ organizationId: ORG_A, ...DEC, recentLimit: 4, upcomingDays: 14, refreshToken: 0, day: "2026-12-15", ...over });
  it("the base currency changed in flight: exactly one new call with the current context, then not dimmed", async () => {
    const slow = deferred();
    getOverview.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(resp(ORG_A, "usd"));
    const view = mount({ currency: "BRL", refreshToken: 0, day: "2026-12-15" });
    view.rerender(props({ currency: "USD" }));
    await act(async () => slow.resolve(resp(ORG_A, "brl")));
    await waitFor(() => expect(view.result.current.data.totals.tag).toBe("usd"));
    await new Promise((r) => setTimeout(r, 60));
    expect(getOverview).toHaveBeenCalledTimes(2);
    expect(view.result.current.isPlaceholder).toBe(false);
  });
});
