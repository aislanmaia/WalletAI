// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { usePortfolioSummary } from "../usePortfolioSummary.js";
import { useInstitution } from "../useInstitution.js";
import { usePosition } from "../usePosition.js";
import { notifyPortfolioChanged } from "../portfolioInvalidation.js";
import { fail, hold, installHttp, ok } from "./portfolioHttpDouble.js";

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => { cleanup(); http?.uninstall(); http = null; clearRequestMemory(); });

const summary = (tag) => ({ state: "active", institutions: [{ account_id: `acc-${tag}` }] });
const institution = (c) => ({ account_id: c.path.split("/").pop(), org: c.params.organization_id });

describe("usePortfolioSummary (E1)", () => {
  it("pede a carteira da organização com a ordem e entrega pronta", async () => {
    http = installHttp([{ match: /^\/investments$/, reply: (c) => ok(summary(c.params.organization_id)) }]);
    const { result } = renderHook(() => usePortfolioSummary({ organizationId: "org-a", sort: "name" }));
    expect(result.current).toMatchObject({ status: "loading", data: null });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.data.institutions[0].account_id).toBe("acc-org-a");
    expect(http.calls[0].params).toEqual({ organization_id: "org-a", sort: "name" });
  });

  it("sem organização não pede nada (idle)", async () => {
    http = installHttp([{ match: /^\/investments$/, reply: () => ok(summary("x")) }]);
    const { result } = renderHook(() => usePortfolioSummary({ organizationId: null }));
    await act(async () => {});
    expect(result.current.status).toBe("idle");
    expect(http.calls).toHaveLength(0);
  });

  it("resposta atrasada da organização anterior é descartada", async () => {
    const slowA = hold();
    http = installHttp([{ match: /^\/investments$/, reply: (c) => (c.params.organization_id === "org-a" ? slowA.reply() : ok(summary("org-b"))) }]);
    const { result, rerender } = renderHook(({ org }) => usePortfolioSummary({ organizationId: org }), { initialProps: { org: "org-a" } });
    await act(async () => {});
    rerender({ org: "org-b" });
    await waitFor(() => expect(result.current.data?.institutions[0].account_id).toBe("acc-org-b"));
    await act(async () => slowA.release(ok(summary("org-a"))));
    await act(async () => {});
    expect(result.current).toMatchObject({ status: "ready", isRefreshing: false });
    expect(result.current.data.institutions[0].account_id).toBe("acc-org-b");
  });

  it("a memória é por organização: trocar de organização nunca mostra a carteira da outra", async () => {
    const slowB = hold();
    http = installHttp([{ match: /^\/investments$/, reply: (c) => (c.params.organization_id === "org-a" ? ok(summary("org-a")) : slowB.reply()) }]);
    const seen = [];
    const { result, rerender } = renderHook(({ org }) => { const r = usePortfolioSummary({ organizationId: org }); seen.push(r.data?.institutions[0].account_id ?? null); return r; }, { initialProps: { org: "org-a" } });
    await waitFor(() => expect(result.current.data?.institutions[0].account_id).toBe("acc-org-a"));
    seen.length = 0;
    rerender({ org: "org-b" });
    await act(async () => {});
    expect(result.current).toMatchObject({ status: "loading", data: null });
    expect(seen).not.toContain("acc-org-a");
    await act(async () => slowB.release(ok(summary("org-b"))));
    await waitFor(() => expect(result.current.data?.institutions[0].account_id).toBe("acc-org-b"));
  });

  it("erro vira error (nunca carteira vazia) e retry refaz", async () => {
    let n = 0;
    http = installHttp([{ match: /^\/investments$/, reply: () => { n += 1; return n === 1 ? fail(500) : ok(summary("ok")); } }]);
    const { result } = renderHook(() => usePortfolioSummary({ organizationId: "org-a" }));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.data).toBeNull();
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });

  it("trocar a ordem refaz o pedido com a chave nova", async () => {
    http = installHttp([{ match: /^\/investments$/, reply: () => ok(summary("x")) }]);
    const { result, rerender } = renderHook(({ sort }) => usePortfolioSummary({ organizationId: "org-a", sort }), { initialProps: { sort: "value" } });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    rerender({ sort: "oldest_check" });
    await waitFor(() => expect(http.calls.map((c) => c.params.sort)).toEqual(["value", "oldest_check"]));
  });
});

describe("useInstitution (E2) e usePosition (E3)", () => {
  it("instituição: pede pelo id, na organização e com a faixa do gráfico", async () => {
    http = installHttp([{ match: /^\/investments\/institutions\/acc-1$/, reply: (c) => ok(institution(c)) }]);
    const { result } = renderHook(() => useInstitution({ organizationId: "org-a", accountId: "acc-1", chartRange: "12m" }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.data).toEqual({ account_id: "acc-1", org: "org-a" });
    expect(http.calls[0].params).toEqual({ organization_id: "org-a", chart_range: "12m" });
  });

  it("instituição: sem id não pede; 404 chega como notFound", async () => {
    http = installHttp([{ match: /^\/investments\/institutions\/gone$/, reply: () => fail(404, { error: "INSTITUTION_NOT_FOUND", params: {} }) }]);
    const none = renderHook(() => useInstitution({ organizationId: "org-a", accountId: null }));
    await act(async () => {});
    expect(none.result.current.status).toBe("idle");
    const gone = renderHook(() => useInstitution({ organizationId: "org-a", accountId: "gone" }));
    await waitFor(() => expect(gone.result.current.status).toBe("error"));
    expect(gone.result.current.error.notFound).toBe(true);
  });

  it("instituição: trocar de organização descarta a resposta atrasada da anterior e nunca mostra o dado dela", async () => {
    const slowA = hold();
    http = installHttp([{ match: /^\/investments\/institutions\/acc-1$/, reply: (c) => (c.params.organization_id === "org-a" ? slowA.reply() : ok(institution(c))) }]);
    const { result, rerender } = renderHook(({ org }) => useInstitution({ organizationId: org, accountId: "acc-1" }), { initialProps: { org: "org-a" } });
    await act(async () => {});
    rerender({ org: "org-b" });
    await waitFor(() => expect(result.current.data?.org).toBe("org-b"));
    await act(async () => slowA.release(ok({ account_id: "acc-1", org: "org-a" })));
    await act(async () => {});
    expect(result.current.data.org).toBe("org-b");
  });

  it("investimento: pede pelo id; resposta atrasada de outra organização é descartada", async () => {
    const slowA = hold();
    http = installHttp([{ match: /^\/investments\/positions\/p-1$/, reply: (c) => (c.params.organization_id === "org-a" ? slowA.reply() : ok({ position_id: "p-1", org: "org-b" })) }]);
    const { result, rerender } = renderHook(({ org }) => usePosition({ organizationId: org, positionId: "p-1" }), { initialProps: { org: "org-a" } });
    await act(async () => {});
    rerender({ org: "org-b" });
    await waitFor(() => expect(result.current.data?.org).toBe("org-b"));
    await act(async () => slowA.release(ok({ position_id: "p-1", org: "org-a" })));
    await act(async () => {});
    expect(result.current.data.org).toBe("org-b");
  });
});

describe("invalidação centralizada (portfolioInvalidation)", () => {
  const routes = [
    { match: /^\/investments$/, reply: () => ok(summary("x")) },
    { match: /^\/investments\/institutions\/(acc-1|acc-2)$/, reply: (c) => ok({ account_id: c.path.split("/").pop() }) },
    { match: /^\/investments\/positions\/(p-1|p-2)$/, reply: (c) => ok({ position_id: c.path.split("/").pop() }) },
  ];

  it("uma escrita da organização refaz a carteira montada, no lugar (sem esqueleto)", async () => {
    http = installHttp(routes);
    const { result } = renderHook(() => usePortfolioSummary({ organizationId: "org-a" }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => notifyPortfolioChanged("org-a"));
    await waitFor(() => expect(http.count(/^\/investments$/)).toBe(2));
    expect(result.current.status).toBe("ready");
    expect(result.current.data).not.toBeNull();
  });

  it("outra organização nunca é tocada", async () => {
    http = installHttp(routes);
    const { result } = renderHook(() => usePortfolioSummary({ organizationId: "org-a" }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => notifyPortfolioChanged("org-b"));
    await act(async () => {});
    expect(http.count(/^\/investments$/)).toBe(1);
  });

  it("uma instituição só reage à dela; o resumo reage a qualquer uma", async () => {
    http = installHttp(routes);
    const one = renderHook(() => useInstitution({ organizationId: "org-a", accountId: "acc-1" }));
    const two = renderHook(() => useInstitution({ organizationId: "org-a", accountId: "acc-2" }));
    const all = renderHook(() => usePortfolioSummary({ organizationId: "org-a" }));
    await waitFor(() => expect([one, two, all].every((h) => h.result.current.status === "ready")).toBe(true));
    act(() => notifyPortfolioChanged("org-a", { accountId: "acc-1" }));
    await waitFor(() => expect(http.count(/institutions\/acc-1$/)).toBe(2));
    await act(async () => {});
    expect(http.count(/institutions\/acc-2$/)).toBe(1);
    await waitFor(() => expect(http.count(/^\/investments$/)).toBe(2));
  });

  it("um investimento só reage ao dele; notificação sem id vale para todos", async () => {
    http = installHttp(routes);
    const one = renderHook(() => usePosition({ organizationId: "org-a", positionId: "p-1" }));
    const two = renderHook(() => usePosition({ organizationId: "org-a", positionId: "p-2" }));
    await waitFor(() => expect([one, two].every((h) => h.result.current.status === "ready")).toBe(true));
    act(() => notifyPortfolioChanged("org-a", { positionId: "p-1" }));
    await waitFor(() => expect(http.count(/positions\/p-1$/)).toBe(2));
    await act(async () => {});
    expect(http.count(/positions\/p-2$/)).toBe(1);
    act(() => notifyPortfolioChanged("org-a"));
    await waitFor(() => expect(http.count(/positions\/p-2$/)).toBe(2));
  });

  it("depois da notificação, uma tela montada depois refaz o pedido (a memória de antes é esquecida)", async () => {
    http = installHttp(routes);
    const first = renderHook(() => usePortfolioSummary({ organizationId: "org-a" }));
    await waitFor(() => expect(first.result.current.status).toBe("ready"));
    first.unmount();
    act(() => notifyPortfolioChanged("org-a"));
    const second = renderHook(() => usePortfolioSummary({ organizationId: "org-a" }));
    expect(second.result.current).toMatchObject({ status: "loading", data: null });
    await waitFor(() => expect(second.result.current.status).toBe("ready"));
    expect(http.count(/^\/investments$/)).toBe(2);
  });

  it("a notificação sem organização não faz nada", async () => {
    http = installHttp(routes);
    const { result } = renderHook(() => usePortfolioSummary({ organizationId: "org-a" }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => notifyPortfolioChanged(null));
    await act(async () => {});
    expect(http.count(/^\/investments$/)).toBe(1);
  });
});
