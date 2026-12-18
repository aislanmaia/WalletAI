// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.fn();
const routeSearch = vi.hoisted(() => ({ current: {} }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useSearch: () => routeSearch.current,
}));

// O gate de "Avaliar com IA" lê o usuário do contexto de páginas.
const pageUser = { subscription: { status: "active", features: [] } };
vi.mock("../../../routing/finclaPageContext.jsx", () => ({
  useFinclaPages: () => ({ user: pageUser }),
}));

vi.mock("../../../../api/consultant", () => ({
  getConsultantClients: vi.fn(),
  getInvestmentsOverview: vi.fn(),
  // A Carteira cruza `clients-at-risk` para marcar o selo de alerta no card:
  // risco é outro eixo que saúde, e sem isto ele ficaria invisível aqui.
  getClientsAtRisk: vi.fn(() => Promise.resolve({ clients: [], total: 0 })),
  recomputeClientHealth: vi.fn(),
  evaluateClientWithAi: vi.fn(),
  newEvaluationRequestId: vi.fn(() => "11111111-1111-4111-8111-111111111111"),
}));

import { evaluateClientWithAi, getConsultantClients, getInvestmentsOverview } from "../../../../api/consultant";
import { __resetStore } from "../../../features/consultant/clientEvaluationStore.js";
import { ConsultantAddClientProvider } from "../../../features/consultant/ConsultantAddClientContext.jsx";
import { ConsultantClientsPage } from "../ConsultantClientsPage.jsx";

function renderWithVersion(clientsVersion) {
  return render(
    <ConsultantAddClientProvider openAddClient={() => {}} clientsVersion={clientsVersion} notifyClientsChanged={() => {}}>
      <ConsultantClientsPage />
    </ConsultantAddClientProvider>,
  );
}

function client(over = {}) {
  return {
    organization_id: over.organization_id ?? "org-x",
    organization_name: over.organization_name ?? "Org X",
    role: "consultant",
    membership_created_at: "2026-06-01T00:00:00Z",
    client_name: over.client_name ?? "Cliente X",
    health: over.health ?? 80,
    balance: over.balance ?? "1000.00",
    savings_pct: over.savings_pct ?? 10,
    debt_pct: over.debt_pct ?? 20,
    trend: over.trend ?? "flat",
    last_active: over.last_active ?? "2026-06-28",
    patrimonio: over.patrimonio ?? "5000.00",
  };
}

const ana = client({ organization_id: "a", client_name: "Ana Beatriz", health: 92, patrimonio: "50000.00" });
const carla = client({ organization_id: "c", client_name: "Carla Dias", health: 30, patrimonio: "12000.00" });

beforeEach(() => {
  routeSearch.current = {};
  vi.mocked(getInvestmentsOverview).mockReset();
  vi.mocked(getInvestmentsOverview).mockResolvedValue({ base: {}, clients: [] });
  navigate.mockReset();
  vi.mocked(getConsultantClients).mockReset();
  // O store das avaliações vive fora do React (é o que faz a run sobreviver ao
  // fechamento do painel) — logo sobrevive também entre os testes.
  __resetStore();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ConsultantClientsPage", () => {
  it("renderiza os cards da carteira (default) e o total", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
    render(<ConsultantClientsPage />);

    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());
    expect(screen.getByText("Carla Dias")).toBeInTheDocument();
    // kicker: "2 clientes · R$ … sob acompanhamento"
    expect(screen.getByText(/2 clientes ·/)).toBeInTheDocument();
  });

  it("alterna para a visão de tabela", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
    render(<ConsultantClientsPage />);
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Tabela" }));
    const table = screen.getByRole("table");
    expect(within(table).getByText("Patrimônio")).toBeInTheDocument();
    expect(within(table).getByText("Ana Beatriz")).toBeInTheDocument();
  });

  it("filtra por faixa de saúde (Frágil → só Carla)", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
    render(<ConsultantClientsPage />);
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /Frágil/ }));
    expect(screen.getByText("Carla Dias")).toBeInTheDocument();
    expect(screen.queryByText("Ana Beatriz")).not.toBeInTheDocument();
  });

  it("busca por nome", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
    render(<ConsultantClientsPage />);
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: "carla" } });
    expect(screen.getByText("Carla Dias")).toBeInTheDocument();
    expect(screen.queryByText("Ana Beatriz")).not.toBeInTheDocument();
  });

  it("mostra estado sem-resultado quando o filtro não casa", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
    render(<ConsultantClientsPage />);
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: "zzz" } });
    expect(screen.getByText("Nenhum cliente encontrado")).toBeInTheDocument();
  });

  it("atualiza a lista quando um cliente é criado (clientsVersion muda)", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [ana] });
    const { rerender } = renderWithVersion(0);
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());
    expect(getConsultantClients).toHaveBeenCalledTimes(1);

    // Criação do cliente → clientsVersion incrementa → refetch (agora com Carla).
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
    rerender(
      <ConsultantAddClientProvider openAddClient={() => {}} clientsVersion={1} notifyClientsChanged={() => {}}>
        <ConsultantClientsPage />
      </ConsultantAddClientProvider>,
    );
    await waitFor(() => expect(getConsultantClients).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Carla Dias")).toBeInTheDocument();
  });

  it("cota cheia → mostra 'Limite do plano atingido' (botão segue ativo → abre o paywall)", async () => {
    const c3 = client({ organization_id: "x3", client_name: "Cli Tres" });
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 3, clients: [ana, carla, c3] });
    render(
      <ConsultantAddClientProvider openAddClient={() => {}} clientsVersion={0} notifyClientsChanged={() => {}} quota={{ limit: 3, used: 3, remaining: 0 }}>
        <ConsultantClientsPage />
      </ConsultantAddClientProvider>,
    );
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());
    expect(screen.getByText("Limite do plano atingido")).toBeInTheDocument();
    // Botão continua ativo — o paywall aparece no modal, não desabilitamos a ação.
    expect(screen.getByRole("button", { name: /Adicionar cliente/ })).not.toBeDisabled();
  });

  it("cota disponível → mostra vagas restantes e botão habilitado", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
    render(
      <ConsultantAddClientProvider openAddClient={() => {}} clientsVersion={0} notifyClientsChanged={() => {}} quota={{ limit: 5, used: 2, remaining: 3 }}>
        <ConsultantClientsPage />
      </ConsultantAddClientProvider>,
    );
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());
    expect(screen.getByText("3 vagas restantes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Adicionar cliente/ })).not.toBeDisabled();
  });

  it("mostra a carteira vazia quando não há clientes", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 0, clients: [] });
    render(<ConsultantClientsPage />);
    await waitFor(() => expect(screen.getByText("Sua carteira está vazia")).toBeInTheDocument());
  });

  it("mostra erro total quando a carga falha", async () => {
    vi.mocked(getConsultantClients).mockRejectedValue(new Error("boom"));
    render(<ConsultantClientsPage />);
    await waitFor(() => expect(screen.getByText("Não foi possível carregar")).toBeInTheDocument());
  });

  it("clicar no card navega para o relatório do cliente com o id da org", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [ana] });
    render(<ConsultantClientsPage />);
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());

    // O card inteiro é clicável (fiel à referência) — clicar o nome abre o relatório.
    fireEvent.click(screen.getByText("Ana Beatriz"));
    expect(navigate).toHaveBeenCalledWith({ to: "/consultant/clients/$id", params: { id: "a" } });
  });
});

/**
 * A Carteira habilita "Avaliar com IA" nos cards e na tabela. Sem o drawer
 * montado na página, o botão fica habilitado e o clique não faz nada — foi
 * exatamente esse o bug encontrado no review da etapa 9.
 */
describe("<ConsultantClientsPage> — Avaliar com IA", () => {
  beforeEach(() => {
    pageUser.subscription = { status: "active", features: ["consultant_ai"] };
  });

  it("abre o drawer de avaliação ao clicar em 'Avaliar com IA'", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [ana] });
    vi.mocked(evaluateClientWithAi).mockReturnValue(new Promise(() => {})); // fica carregando

    renderWithVersion(0);
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const avaliar = screen.getAllByRole("button", { name: /Avaliar com IA/ })[0];
    expect(avaliar).toBeEnabled();
    fireEvent.click(avaliar);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Ana Beatriz")).toBeInTheDocument();
    expect(within(dialog).getByText(/Analisando dados de Ana/)).toBeInTheDocument();
    // `{}, false` = body vazio e sem `?refresh`: abrir o drawer PODE cair no cache
    // do backend. Só o "Recalcular" explícito manda `refresh=true` (dívida 1.1b).
    expect(evaluateClientWithAi).toHaveBeenCalledWith(
      "a", "11111111-1111-4111-8111-111111111111", {}, false
    );
  });

  it("fechar e reabrir o painel NÃO dispara uma segunda avaliação paga", async () => {
    // O bug mais caro que este código já teve. Fechar desmontava o drawer e
    // matava o estado da run; reabrir montava tudo de novo, gerava um
    // `X-Request-Id` novo e disparava OUTRA avaliação — em paralelo com a
    // primeira, que o backend levava até o fim e cobrava do mesmo jeito.
    // Medido no ledger: 2 runs do mesmo cliente com 4s de diferença, 45.853
    // tokens de entrada para uma avaliação só. O 409 não pega (é por request-id)
    // e o cache não pega (só enxerga runs terminadas).
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [ana] });
    vi.mocked(evaluateClientWithAi).mockReturnValue(new Promise(() => {})); // fica em voo

    renderWithVersion(0);
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());

    fireEvent.click(screen.getAllByRole("button", { name: /Avaliar com IA/ })[0]);
    await screen.findByRole("dialog");
    expect(evaluateClientWithAi).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getAllByRole("button", { name: /Avaliar com IA/ })[0]);
    const dialog = await screen.findByRole("dialog");

    // Reabriu na MESMA run: ainda carregando, e nenhuma requisição nova.
    expect(within(dialog).getByText(/Analisando dados de Ana/)).toBeInTheDocument();
    expect(evaluateClientWithAi).toHaveBeenCalledTimes(1);
  });

  it("avaliar A, espiar B e voltar para A não paga o A duas vezes", async () => {
    // Medido no ledger antes da correção: o consultor pediu Carlos, abriu Mariana,
    // voltou ao Carlos — e a volta disparou uma SEGUNDA avaliação do Carlos, que
    // voltou `blocked`. Ele viu "Não foi possível avaliar" enquanto a primeira run
    // do Carlos, que deu `ok` e custou 9.831 tokens, era descartada. Três runs
    // pagas para dois clientes.
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
    vi.mocked(evaluateClientWithAi).mockReturnValue(new Promise(() => {})); // tudo fica em voo

    renderWithVersion(0);
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());

    // A busca isola um cliente por vez. Clicar por índice dependeria da ordenação
    // da carteira (saúde ascendente), que não é o assunto deste teste — e foi o
    // que me fez ler um falso negativo aqui.
    const avaliarCliente = (nome) => {
      fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: nome } });
      fireEvent.click(screen.getByRole("button", { name: /Avaliar com IA/ }));
      return screen.findByRole("dialog");
    };
    const fechar = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    };

    await avaliarCliente("ana"); // A
    await fechar();

    await avaliarCliente("carla"); // B — a run de A segue em voo
    await fechar();

    const dialog = await avaliarCliente("ana"); // volta para A, ainda rodando

    // Reencontrou a run de A em voo — não disparou outra.
    expect(within(dialog).getByText(/Analisando dados de Ana/)).toBeInTheDocument();
    // Uma chamada por cliente. Nunca duas para o mesmo.
    expect(vi.mocked(evaluateClientWithAi).mock.calls.map((c) => c[0])).toEqual(["a", "c"]);
    // Três ciclos de abrir/fechar, e cada fechamento ainda refaz o fetch da
    // carteira: sob a suíte inteira em paralelo isto passa dos 5s padrão.
  }, 15_000);

  it("a avaliação sobrevive ao fechamento: reabrir mostra o resultado que chegou com o painel fechado", async () => {
    // O consultor fecha o painel para ir fazer outra coisa. A avaliação continua
    // no servidor; quando ele volta, o resultado tem de estar lá — não uma tela
    // em branco nem uma requisição nova.
    let entregar;
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [ana] });
    vi.mocked(evaluateClientWithAi).mockReturnValue(new Promise((r) => { entregar = r; }));

    renderWithVersion(0);
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());

    fireEvent.click(screen.getAllByRole("button", { name: /Avaliar com IA/ })[0]);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // A IA responde com o painel FECHADO.
    await act(async () => {
      entregar({
        correlation_id: "11111111-1111-4111-8111-111111111111",
        output: {
          summary: "Cliente em atenção.",
          health_read: { score: 61, label: "Atenção", headline: "Renda comprometida." },
          action_plan: [], watch_points: [], charts: [], disclaimers: [],
        },
      });
    });

    fireEvent.click(screen.getAllByRole("button", { name: /Avaliar com IA/ })[0]);
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByText("Cliente em atenção.")).toBeInTheDocument();
    expect(evaluateClientWithAi).toHaveBeenCalledTimes(1);
  });

  // O backend barra com 403; o gate no cliente evita o round-trip e comunica o
  // motivo antes do clique.
  it("mantém 'Avaliar com IA' trancado quando o plano não inclui consultant_ai", async () => {
    pageUser.subscription = { status: "active", features: ["multi_org_dashboard"] };
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [ana] });

    renderWithVersion(0);
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());

    const avaliar = screen.getAllByRole("button", { name: /Avaliar com IA/ })[0];
    expect(avaliar).toBeDisabled();
    expect(avaliar).toHaveAttribute("title", expect.stringContaining("plano Pro"));

    fireEvent.click(avaliar);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(evaluateClientWithAi).not.toHaveBeenCalled();
  });

  it("cliente incerto na Carteira: selo 'Incerto' no card, sem o código técnico", async () => {
    const { getClientsAtRisk } = await import("../../../../api/consultant");
    vi.mocked(getClientsAtRisk).mockResolvedValueOnce({
      clients: [{ organization_id: "a", uncertain: true, risk_score: 0, main_situation: "debt_incomplete: conta de dívidas incompleta (piso 20%, limite 70%)" }],
      total: 1,
    });
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [ana] });
    const { container } = render(<ConsultantClientsPage />);
    await waitFor(() => expect(screen.getByTestId("uncertain-badge")).toBeInTheDocument());
    expect(container.textContent).not.toContain("debt_incomplete");
  });

  describe("ordem 'Investimentos' (R-PC11, F45)", () => {
    const total = (amount) => ({ total: { amount, currency: "BRL" }, by_currency: [{ amount, currency: "BRL" }], consolidation: { target_currency: "BRL", rates: [], unavailable: null } });
    const overview = { base: {}, clients: [
      { organization_id: "a", client_name: "Ana Beatriz", state: "active", invested: total("50000.00") },
      { organization_id: "c", client_name: "Carla Dias", state: "active", invested: total("90000.00") },
      { organization_id: "z", client_name: "Zeca Nunes", state: "none", invested: null },
    ] };
    const zeca = client({ organization_id: "z", client_name: "Zeca Nunes", health: 10 });
    const names = () => screen.getAllByText(/^(Ana Beatriz|Carla Dias|Zeca Nunes)$/).map((n) => n.textContent);

    it("?sort=investments opens already ordered: biggest first, no investment last", async () => {
      routeSearch.current = { sort: "investments" };
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 3, clients: [zeca, ana, carla] });
      vi.mocked(getInvestmentsOverview).mockResolvedValue(overview);
      render(<ConsultantClientsPage />);
      await waitFor(() => expect(names()).toEqual(["Carla Dias", "Ana Beatriz", "Zeca Nunes"]));
    });

    it("clicking 'Investimentos' orders the list by invested, biggest first", async () => {
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 3, clients: [zeca, ana, carla] });
      vi.mocked(getInvestmentsOverview).mockResolvedValue(overview);
      render(<ConsultantClientsPage />);
      await screen.findByText("Ana Beatriz");
      fireEvent.click(screen.getByRole("button", { name: "Investimentos" }));
      await waitFor(() => expect(names()).toEqual(["Carla Dias", "Ana Beatriz", "Zeca Nunes"]));
    });

    it("if E23 fails the list still renders and the failure is said plainly (never an unsorted list posing as sorted)", async () => {
      routeSearch.current = { sort: "investments" };
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
      vi.mocked(getInvestmentsOverview).mockRejectedValue(new Error("boom"));
      render(<ConsultantClientsPage />);
      expect(await screen.findByText("Ana Beatriz")).toBeInTheDocument();
      expect(screen.getByText("Carla Dias")).toBeInTheDocument();
      expect(await screen.findByText("Não foi possível carregar os investimentos para ordenar.")).toBeInTheDocument();
    });

    it("while E23 is loading a short hint sits next to the sort; once it arrives the hint goes and the list is sorted once", async () => {
      routeSearch.current = { sort: "investments" };
      let resolve;
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 3, clients: [zeca, ana, carla] });
      vi.mocked(getInvestmentsOverview).mockReturnValue(new Promise((r) => { resolve = r; }));
      render(<ConsultantClientsPage />);
      await screen.findByText("Ana Beatriz");
      expect(screen.getByText("Carregando investimentos para ordenar…")).toBeInTheDocument();
      await act(async () => { resolve(overview); });
      await waitFor(() => expect(names()).toEqual(["Carla Dias", "Ana Beatriz", "Zeca Nunes"]));
      expect(screen.queryByText("Carregando investimentos para ordenar…")).toBeNull();
    });

    it("E23 is not requested while the sort is not Investimentos", async () => {
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
      render(<ConsultantClientsPage />);
      await screen.findByText("Ana Beatriz");
      expect(getInvestmentsOverview).not.toHaveBeenCalled();
      expect(screen.queryByText(/para ordenar/)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Investimentos" }));
      await waitFor(() => expect(getInvestmentsOverview).toHaveBeenCalledTimes(1));
    });

    it("a refresh (clients list changed) refetches E23 together with the list", async () => {
      routeSearch.current = { sort: "investments" };
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
      vi.mocked(getInvestmentsOverview).mockResolvedValue(overview);
      const view = (v) => (
        <ConsultantAddClientProvider openAddClient={() => {}} clientsVersion={v} notifyClientsChanged={() => {}}>
          <ConsultantClientsPage />
        </ConsultantAddClientProvider>
      );
      const { rerender } = render(view(0));
      await screen.findByText("Ana Beatriz");
      await waitFor(() => expect(getInvestmentsOverview).toHaveBeenCalledTimes(1));
      rerender(view(1));
      await waitFor(() => expect(getConsultantClients).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(getInvestmentsOverview).toHaveBeenCalledTimes(2));
    });
  });

  describe("ordenação: direção padrão e URL (?sort=)", () => {
    const dirLabel = () => screen.getByRole("button", { name: /^Ordem (crescente|decrescente)$/ }).getAttribute("aria-label");

    it("each key resets the direction to its default (investments desc, others asc)", async () => {
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
      render(<ConsultantClientsPage />);
      await screen.findByText("Ana Beatriz");
      expect(dirLabel()).toBe("Ordem crescente");
      fireEvent.click(screen.getByRole("button", { name: "Investimentos" }));
      expect(dirLabel()).toBe("Ordem decrescente");
      fireEvent.click(screen.getByRole("button", { name: "Nome" }));
      expect(dirLabel()).toBe("Ordem crescente");
      fireEvent.click(screen.getByRole("button", { name: "Investimentos" }));
      fireEvent.click(screen.getByRole("button", { name: "Saúde" }));
      expect(dirLabel()).toBe("Ordem crescente");
      fireEvent.click(screen.getByRole("button", { name: "Investimentos" }));
      fireEvent.click(screen.getByRole("button", { name: "Patrimônio" }));
      expect(dirLabel()).toBe("Ordem crescente");
    });

    it("changing the sort writes ?sort= back with replace (no history entry)", async () => {
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [ana, carla] });
      render(<ConsultantClientsPage />);
      await screen.findByText("Ana Beatriz");
      fireEvent.click(screen.getByRole("button", { name: "Nome" }));
      expect(navigate).toHaveBeenLastCalledWith({ to: "/consultant/clients", search: { sort: "name" }, replace: true });
    });

    it("honors every ?sort= value the route accepts, not only investments", async () => {
      routeSearch.current = { sort: "name" };
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [carla, ana] });
      render(<ConsultantClientsPage />);
      await screen.findByText("Ana Beatriz");
      const order = screen.getAllByText(/^(Ana Beatriz|Carla Dias)$/).map((n) => n.textContent);
      expect(order).toEqual(["Ana Beatriz", "Carla Dias"]);
    });
  });
});
