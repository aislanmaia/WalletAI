import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createOrganization: vi.fn(),
  updateMyProfile: vi.fn(),
  getMyOrganizations: vi.fn(),
  createRecurringSeries: vi.fn(),
  createCreditCard: vi.fn(),
  listTags: vi.fn(),
  updateTag: vi.fn(),
  createOrganizationInvitations: vi.fn(),
  updateOrganization: vi.fn(),
  listRecurringSeries: vi.fn(),
  formatOnboardingApiError: vi.fn((error) => String(error)),
}));

vi.mock("../../../data/onboardingAdapter", () => ({
  createOrganization: mocks.createOrganization,
  updateMyProfile: mocks.updateMyProfile,
  getMyOrganizations: mocks.getMyOrganizations,
  createRecurringSeries: mocks.createRecurringSeries,
  createCreditCard: mocks.createCreditCard,
  listTags: mocks.listTags,
  updateTag: mocks.updateTag,
  createOrganizationInvitations: mocks.createOrganizationInvitations,
  updateOrganization: mocks.updateOrganization,
  listRecurringSeries: mocks.listRecurringSeries,
  formatOnboardingApiError: mocks.formatOnboardingApiError,
}));

import { submitOnboarding } from "../onboardingApi.js";

const tagType = { id: "tt-cat", name: "categoria" };

describe("submitOnboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-24T12:00:00Z"));

    mocks.createOrganization.mockResolvedValue({
      organization: { id: "org-1", name: "Casa", org_type: "couple" },
    });
    mocks.updateMyProfile.mockResolvedValue({});
    mocks.getMyOrganizations.mockResolvedValue({
      organizations: [{ organization: { id: "org-1", name: "Casa", org_type: "couple" } }],
      total: 1,
    });
    mocks.createRecurringSeries.mockResolvedValue({ id: "rt-1" });
    mocks.createCreditCard.mockResolvedValue({ id: 1 });
    mocks.listTags.mockResolvedValue({
      tags: [
        {
          id: "t-home",
          name: "Housing",
          icon_key: "home",
          color: "#111",
          sort_order: 9,
          tag_type: tagType,
          parent_category_tag_id: null,
        },
        {
          id: "t-food",
          name: "Food & Groceries",
          icon_key: "shopping-cart",
          color: "#222",
          sort_order: 0,
          tag_type: tagType,
          parent_category_tag_id: null,
        },
        {
          id: "t-car",
          name: "Transport",
          icon_key: "car",
          color: "#333",
          sort_order: 1,
          tag_type: tagType,
          parent_category_tag_id: null,
        },
        { id: "t-salary", name: "Work & Salary", system_key: "work_salary", allowed_transaction_types: ["income"], tag_type: tagType, parent_category_tag_id: null },
        { id: "t-none", name: "Uncategorized", system_key: "uncategorized", allowed_transaction_types: ["income", "expense", "refund"], tag_type: tagType, parent_category_tag_id: null },
      ],
    });
    mocks.updateTag.mockResolvedValue({ id: "t-x" });
    mocks.createOrganizationInvitations.mockResolvedValue({ invitations: [] });
    mocks.updateOrganization.mockResolvedValue({ id: "org-1", name: "Casa" });
    mocks.listRecurringSeries.mockResolvedValue({ series: [] });
  });

  it("persiste a receita recorrente configurada no onboarding", async () => {
    await submitOnboarding({
      orgNome: "Casa",
      orgTipo: "couple",
      temRec: "sim",
      recDesc: "Salário",
      recVal: "2200,00",
      recDia: "10",
      recTipo: "fixo",
    });

    expect(mocks.updateMyProfile).toHaveBeenCalledWith({
      onboarding_completed: true,
    });
    expect(mocks.createRecurringSeries).toHaveBeenCalledWith("org-1", {
      type: "income",
      description: "Salário",
      value: 2200,
      payment_method: "pix",
      frequency: "monthly",
      start_date: "2026-03-24",
      day_of_month: 10,
      value_kind: "exact",
      tag_ids: ["t-salary"],
    });
  });

  it("a receita recorrente cai em 'Sem categoria' quando a organização não tem 'Salário e trabalho'", async () => {
    mocks.listTags.mockResolvedValue({ tags: [{ id: "t-none", name: "Uncategorized", system_key: "uncategorized", allowed_transaction_types: ["income", "expense"], tag_type: tagType, parent_category_tag_id: null }] });
    await submitOnboarding({ orgNome: "Casa", orgTipo: "couple", temRec: "sim", recDesc: "Salário", recVal: "2200,00", recDia: "10", recTipo: "fixo" });
    expect(mocks.createRecurringSeries).toHaveBeenCalledWith("org-1", expect.objectContaining({ tag_ids: ["t-none"] }));
  });

  it("sem categoria que aceite receita, nem tenta criar a série e avisa (o passo é opcional)", async () => {
    mocks.listTags.mockResolvedValue({ tags: [{ id: "t-home", name: "Housing", system_key: "housing", allowed_transaction_types: ["expense"], tag_type: tagType, parent_category_tag_id: null }] });
    const result = await submitOnboarding({ orgNome: "Casa", orgTipo: "couple", temRec: "sim", recDesc: "Salário", recVal: "2200,00", recDia: "10", recTipo: "fixo" });
    expect(mocks.createRecurringSeries).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).toContain("Não foi possível salvar a receita recorrente.");
  });

  it("uma categoria sem a lista de tipos permitidos não conta como aceitando receita", async () => {
    mocks.listTags.mockResolvedValue({ tags: [{ id: "t-salary", name: "Work & Salary", system_key: "work_salary", tag_type: tagType, parent_category_tag_id: null }] });
    await submitOnboarding({ orgNome: "Casa", orgTipo: "couple", temRec: "sim", recDesc: "Salário", recVal: "2200,00", recDia: "10", recTipo: "fixo" });
    expect(mocks.createRecurringSeries).not.toHaveBeenCalled();
  });

  it("busca as categorias uma só vez por onboarding", async () => {
    await submitOnboarding({ orgNome: "Casa", orgTipo: "couple", temRec: "sim", recDesc: "Salário", recVal: "2200,00", recDia: "10", recTipo: "fixo", cats: ["casa"] });
    expect(mocks.listTags).toHaveBeenCalledTimes(1);
  });

  it("persiste o cartão configurado no onboarding", async () => {
    await submitOnboarding({
      orgNome: "Casa",
      orgTipo: "couple",
      temCartao: "sim",
      cardNome: "Nubank Roxinho",
      card4: "1234",
      cardLim: "5.000,00",
      cardVenc: "10",
      temRec: "nao",
    });

    expect(mocks.createCreditCard).toHaveBeenCalledWith({
      organization_id: "org-1",
      last4: "1234",
      brand: "Nubank Roxinho",
      due_day: 10,
      description: "Nubank Roxinho",
      credit_limit: 5000,
      closing_day: undefined,
      color: undefined,
    });
  });

  it("atualiza apenas tags de categoria já seedadas (PATCH), por icon_key", async () => {
    await submitOnboarding({
      orgNome: "Casa",
      orgTipo: "couple",
      cats: ["moradia", "alimentacao", "transporte"],
      temRec: "nao",
      temCartao: "nao",
    });

    expect(mocks.listTags).toHaveBeenCalledWith("org-1", "categoria");
    expect(mocks.updateTag).toHaveBeenCalledTimes(3);
    expect(mocks.updateTag).toHaveBeenNthCalledWith(1, "t-home", {
      name: "Housing",
      tag_type_id: "tt-cat",
      color: "#111",
      icon_key: "home",
      parent_category_tag_id: null,
      sort_order: 0,
      is_onboarding_highlight: true,
    });
    expect(mocks.updateTag).toHaveBeenNthCalledWith(2, "t-food", {
      name: "Food & Groceries",
      tag_type_id: "tt-cat",
      color: "#222",
      icon_key: "shopping-cart",
      parent_category_tag_id: null,
      sort_order: 1,
      is_onboarding_highlight: true,
    });
    expect(mocks.updateTag).toHaveBeenNthCalledWith(3, "t-car", {
      name: "Transport",
      tag_type_id: "tt-cat",
      color: "#333",
      icon_key: "car",
      parent_category_tag_id: null,
      sort_order: 2,
      is_onboarding_highlight: true,
    });
  });

  it("marca onboarding como concluído apenas depois de persistir as demais etapas", async () => {
    await submitOnboarding({
      orgNome: "Casa",
      orgTipo: "couple",
      cats: ["moradia"],
      temRec: "sim",
      recDesc: "Salário",
      recVal: "2200,00",
      recDia: "10",
      temCartao: "sim",
      cardNome: "Nubank Roxinho",
      card4: "1234",
      cardLim: "5.000,00",
      cardVenc: "10",
    });

    const profileCallOrder = mocks.updateMyProfile.mock.invocationCallOrder[0];
    const createOrgCallOrder = mocks.createOrganization.mock.invocationCallOrder[0];
    const recurringCallOrder = mocks.createRecurringSeries.mock.invocationCallOrder[0];
    const creditCardCallOrder = mocks.createCreditCard.mock.invocationCallOrder[0];
    const categoryCallOrder = mocks.updateTag.mock.invocationCallOrder[0];

    expect(mocks.createOrganization).toHaveBeenCalledWith({
      name: "Casa",
      description: expect.any(String),
      org_type: "couple",
      monthly_income: 2200,
    });

    expect(profileCallOrder).toBeGreaterThan(createOrgCallOrder);
    expect(profileCallOrder).toBeGreaterThan(recurringCallOrder);
    expect(profileCallOrder).toBeGreaterThan(creditCardCallOrder);
    expect(profileCallOrder).toBeGreaterThan(categoryCallOrder);
  });

  describe("valores lidos na moeda base escolhida (#284)", () => {
    it("organização em US$: renda '1,500' é 1500 e limite '2,500.00' é 2500", async () => {
      await submitOnboarding({
        orgNome: "Casa", orgTipo: "couple", orgMoeda: "USD",
        temRec: "sim", recDesc: "Salário", recVal: "1,500", recDia: "10", recTipo: "fixo",
        temCartao: "sim", cardNome: "Chase", card4: "1234", cardLim: "2,500.00", cardVenc: "10",
      });
      expect(mocks.createOrganization).toHaveBeenCalledWith(expect.objectContaining({ base_currency: "USD", monthly_income: 1500 }));
      expect(mocks.createRecurringSeries).toHaveBeenCalledWith("org-1", expect.objectContaining({ value: 1500 }));
      expect(mocks.createCreditCard).toHaveBeenCalledWith(expect.objectContaining({ credit_limit: 2500 }));
    });

    it("organização em US$ com valor ambíguo: para antes de criar qualquer coisa (nem limite 0, nem renda sumida)", async () => {
      await expect(submitOnboarding({
        orgNome: "Casa", orgTipo: "couple", orgMoeda: "USD",
        temRec: "sim", recDesc: "Salário", recVal: "1234,567", recDia: "10", recTipo: "fixo",
      })).rejects.toThrow("Valor da receita inválido.");
      await expect(submitOnboarding({
        orgNome: "Casa", orgTipo: "couple", orgMoeda: "USD", temRec: "nao",
        temCartao: "sim", cardNome: "Chase", card4: "1234", cardLim: "0,500", cardVenc: "10",
      })).rejects.toThrow("Limite do cartão inválido.");
      expect(mocks.createOrganization).not.toHaveBeenCalled();
      expect(mocks.createCreditCard).not.toHaveBeenCalled();
    });

    it("cartão sem nome ('Preencher depois') com limite inválido: não trava — nenhum cartão é criado", async () => {
      await submitOnboarding({
        orgNome: "Casa", orgTipo: "couple", orgMoeda: "USD", temRec: "nao",
        temCartao: "sim", cardNome: "  ", card4: "", cardLim: "0,500", cardVenc: "",
      });
      expect(mocks.createOrganization).toHaveBeenCalled();
      expect(mocks.createCreditCard).not.toHaveBeenCalled();
    });

    it("organização em R$: '1.500' continua 1500 e '1,5' continua 1,5", async () => {
      await submitOnboarding({
        orgNome: "Casa", orgTipo: "couple", orgMoeda: "BRL",
        temRec: "sim", recDesc: "Salário", recVal: "1,5", recDia: "10", recTipo: "fixo",
        temCartao: "sim", cardNome: "Nubank", card4: "1234", cardLim: "1.500", cardVenc: "10",
      });
      expect(mocks.createOrganization).toHaveBeenCalledWith(expect.objectContaining({ monthly_income: 1.5 }));
      expect(mocks.createCreditCard).toHaveBeenCalledWith(expect.objectContaining({ credit_limit: 1500 }));
    });
  });

  describe("moeda base", () => {
    it("NÃO viaja quando é real — o backend já tem BRL como padrão", async () => {
      // Mandar o padrão de volta seria ruído no corpo, e faria toda organização
      // brasileira carregar um campo que não decide nada.
      await submitOnboarding({ orgNome: "Casa", orgTipo: "couple", orgMoeda: "BRL" });

      expect(mocks.createOrganization).toHaveBeenCalledWith(
        expect.not.objectContaining({ base_currency: expect.anything() }),
      );
    });

    it("viaja quando a pessoa escolheu outra", async () => {
      // A moeda base é imutável depois da criação (ADR-0001): este é o ÚNICO
      // momento em que ela pode ser dita, e perdê-la aqui é definitivo.
      await submitOnboarding({ orgNome: "Casa", orgTipo: "couple", orgMoeda: "EUR" });

      expect(mocks.createOrganization).toHaveBeenCalledWith(
        expect.objectContaining({ base_currency: "EUR" }),
      );
    });

    it("ausente se comporta como real", async () => {
      await submitOnboarding({ orgNome: "Casa", orgTipo: "couple" });

      expect(mocks.createOrganization).toHaveBeenCalledWith(
        expect.not.objectContaining({ base_currency: expect.anything() }),
      );
    });
  });

  describe("fuso do cadastro (F-K1, §3.6 U)", () => {
    // T22 = 2026-12-13T01:00Z: 12/12 em São Paulo, 13/12 em Tóquio.
    it("the recurring start date is the day in the chosen zone, not the device's", async () => {
      vi.setSystemTime(new Date("2026-12-13T01:00:00Z"));
      await submitOnboarding({ orgNome: "Casa", orgTipo: "couple", temRec: "sim", recVal: "1000", recDia: 5, timezone: "Asia/Tokyo" });
      expect(mocks.createRecurringSeries.mock.calls[0][1].start_date).toBe("2026-12-13");
    });

    it("without a chosen zone the day is the default zone's (America/Sao_Paulo), never the device's", async () => {
      vi.setSystemTime(new Date("2026-12-13T01:00:00Z"));
      await submitOnboarding({ orgNome: "Casa", orgTipo: "couple", temRec: "sim", recVal: "1000", recDia: 5 });
      expect(mocks.createRecurringSeries.mock.calls[0][1].start_date).toBe("2026-12-12");
    });

    it("the chosen zone travels on create; a reused organization keeps the one it has", async () => {
      await submitOnboarding({ orgNome: "Casa", orgTipo: "couple", timezone: "America/New_York" });
      expect(mocks.createOrganization).toHaveBeenCalledWith(expect.objectContaining({ timezone: "America/New_York" }));
      mocks.createOrganization.mockClear();
      mocks.getMyOrganizations.mockResolvedValue({
        organizations: [{ organization: { id: "org-9", timezone: "America/Sao_Paulo" }, membership: { role: "owner" } }],
        total: 1,
      });
      mocks.updateOrganization.mockResolvedValue({ id: "org-9", timezone: "America/Sao_Paulo" });
      await submitOnboarding({ orgNome: "Casa", orgTipo: "couple", timezone: "America/New_York" });
      expect(mocks.createOrganization).not.toHaveBeenCalled();
      expect(mocks.updateOrganization.mock.calls[0][1]).not.toHaveProperty("timezone");
    });
  });

  it("envia convites por e-mail após criar a organização e antes de marcar onboarding concluído", async () => {
    await submitOnboarding({
      orgNome: "Casa",
      orgTipo: "couple",
      temRec: "nao",
      temCartao: "nao",
      membros: ["  Ana@Exemplo.com ", "ana@exemplo.com", "bob@teste.org"],
    });

    expect(mocks.createOrganizationInvitations).toHaveBeenCalledWith("org-1", [
      "ana@exemplo.com",
      "bob@teste.org",
    ]);

    const profileOrder = mocks.updateMyProfile.mock.invocationCallOrder[0];
    const inviteOrder = mocks.createOrganizationInvitations.mock.invocationCallOrder[0];
    expect(profileOrder).toBeGreaterThan(inviteOrder);
  });

  it("nao cria cartao quando os 4 digitos nao foram informados", async () => {
    await submitOnboarding({
      orgNome: "Casa",
      orgTipo: "couple",
      temCartao: "sim",
      cardNome: "Nubank Roxinho",
      card4: "12",
      cardLim: "5.000,00",
      cardVenc: "10",
      temRec: "nao",
    });

    expect(mocks.createCreditCard).not.toHaveBeenCalled();
    expect(mocks.updateMyProfile).toHaveBeenCalledWith({ onboarding_completed: true });
  });

  it("reusa a organizacao de uma tentativa anterior em vez de criar outra", async () => {
    mocks.getMyOrganizations.mockResolvedValue({
      organizations: [
        {
          organization: { id: "org-antiga", name: "Casa", created_at: "2026-08-20T01:11:41" },
          membership: { id: "m-1", role: "owner", created_at: "2026-08-20T01:11:41" },
        },
      ],
      total: 1,
    });
    mocks.updateOrganization.mockResolvedValue({ id: "org-antiga", name: "Casa Nova" });

    const result = await submitOnboarding({
      orgNome: "Casa Nova",
      orgTipo: "couple",
      temRec: "nao",
      temCartao: "nao",
    });

    expect(mocks.createOrganization).not.toHaveBeenCalled();
    expect(mocks.updateOrganization).toHaveBeenCalledWith(
      "org-antiga",
      expect.objectContaining({ name: "Casa Nova", org_type: "couple" }),
    );
    expect(result.activeOrgId).toBe("org-antiga");
  });

  it("reusa a organizacao mais recente quando ha varias de tentativas anteriores", async () => {
    mocks.getMyOrganizations.mockResolvedValue({
      organizations: [
        {
          organization: { id: "org-1a", name: "Casa", created_at: "2026-08-20T01:11:41" },
          membership: { id: "m-1", role: "owner", created_at: "2026-08-20T01:11:41" },
        },
        {
          organization: { id: "org-2a", name: "Casa", created_at: "2026-08-20T01:15:33" },
          membership: { id: "m-2", role: "owner", created_at: "2026-08-20T01:15:33" },
        },
      ],
      total: 2,
    });

    await submitOnboarding({ orgNome: "Casa", orgTipo: "couple", temRec: "nao", temCartao: "nao" });

    expect(mocks.createOrganization).not.toHaveBeenCalled();
    expect(mocks.updateOrganization).toHaveBeenCalledWith("org-2a", expect.anything());
  });

  it("ignora organizacao em que o usuario nao e owner", async () => {
    mocks.getMyOrganizations.mockResolvedValue({
      organizations: [
        {
          organization: { id: "org-de-terceiro", name: "Time", created_at: "2026-08-01T10:00:00" },
          membership: { id: "m-9", role: "member", created_at: "2026-08-01T10:00:00" },
        },
      ],
      total: 1,
    });

    await submitOnboarding({ orgNome: "Casa", orgTipo: "couple", temRec: "nao", temCartao: "nao" });

    expect(mocks.createOrganization).toHaveBeenCalled();
    expect(mocks.updateOrganization).not.toHaveBeenCalled();
  });

  it("conclui o onboarding mesmo quando o cartao falha, e devolve o aviso", async () => {
    mocks.createCreditCard.mockRejectedValue(new Error("422"));

    const result = await submitOnboarding({
      orgNome: "Casa",
      orgTipo: "couple",
      temCartao: "sim",
      cardNome: "Nubank Roxinho",
      card4: "1234",
      cardLim: "5.000,00",
      cardVenc: "10",
      temRec: "nao",
    });

    expect(mocks.updateMyProfile).toHaveBeenCalledWith({ onboarding_completed: true });
    expect(result.warnings).toEqual(["Não foi possível salvar o cartão."]);
  });

  it("conclui o onboarding mesmo quando as categorias falham", async () => {
    mocks.listTags.mockRejectedValue(new Error("500"));

    const result = await submitOnboarding({
      orgNome: "Casa",
      orgTipo: "couple",
      cats: ["moradia"],
      temRec: "nao",
      temCartao: "nao",
    });

    expect(mocks.updateMyProfile).toHaveBeenCalledWith({ onboarding_completed: true });
    expect(result.warnings).toEqual(["Não foi possível destacar as categorias escolhidas."]);
  });

  it("nao duplica a receita recorrente ao reusar organizacao", async () => {
    mocks.getMyOrganizations.mockResolvedValue({
      organizations: [
        {
          organization: { id: "org-antiga", name: "Casa", created_at: "2026-08-20T01:11:41" },
          membership: { id: "m-1", role: "owner", created_at: "2026-08-20T01:11:41" },
        },
      ],
      total: 1,
    });
    mocks.listRecurringSeries.mockResolvedValue({
      series: [{ id: "rs-1", type: "income", description: "Salário" }],
    });

    await submitOnboarding({
      orgNome: "Casa",
      orgTipo: "couple",
      temRec: "sim",
      recDesc: "Salário",
      recVal: "12.000,00",
      recDia: "5",
      temCartao: "nao",
    });

    expect(mocks.createRecurringSeries).not.toHaveBeenCalled();
  });
});
