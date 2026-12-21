// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../clientView/clientViewContext.js", async (orig) => ({ ...(await orig()), useClientView: () => ({ isClientView: false }) }));
vi.mock("../../../../api/push", () => ({ getPushConfig: vi.fn(), getPushPreferences: vi.fn(), updatePushPreferences: vi.fn() }));
vi.mock("../../../../pwa/push.js", () => ({ getPushSupport: vi.fn(), getDeviceState: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn(), subscriptionMatchesKey: vi.fn(() => true) }));
vi.mock("../../../../pwa/InstallSheet.jsx", () => ({ useInstallSupport: () => "ios", InstallSheet: () => null }));

import { getPushConfig, getPushPreferences, updatePushPreferences } from "../../../../api/push";
import { getDeviceState, getPushSupport } from "../../../../pwa/push.js";
import { PushNotificationsSettings } from "../PushNotificationsSettings.jsx";

const NINE = { invoice: true, recurring_due: true, budget: true, goal: true, debt: true, weekly_summary: true, idle: true, investment_maturity: true, investment_check: true };
const NAME = "Sugestões de quem acompanha suas finanças";
const WHEN = "Quando quem acompanha suas finanças manda uma sugestão de investimento; tocar leva direto ao cartão.";
const ORDER = ["Faturas", "Contas do dia", "Dívidas", "Vencimento de investimentos", "Conferir investimentos", NAME, "Orçamentos", "Metas", "Resumo da semana", "Lembrete de registrar"];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPushConfig).mockResolvedValue({ enabled: true, vapid_public_key: "K" });
  vi.mocked(getPushSupport).mockReturnValue("available");
  vi.mocked(getDeviceState).mockResolvedValue({ serviceWorker: true, subscription: null });
});
afterEach(cleanup);

describe("B11 NT3: Sugestões de quem acompanha suas finanças", () => {
  it("com consultor: 6ª linha (R-NT1), texto exato, fundo da superfície, e 10 interruptores", async () => {
    vi.mocked(getPushPreferences).mockResolvedValue({ ...NINE, advisor_suggestion: true, has_consultant: true });
    render(<PushNotificationsSettings />);
    expect(await screen.findByText(WHEN)).toBeTruthy();
    expect(screen.getAllByRole("switch").map((s) => s.getAttribute("aria-label"))).toEqual(["Avisos neste aparelho", ...ORDER]);
    expect(screen.getByRole("switch", { name: NAME }).parentElement.style.background).toBe("rgb(255, 255, 255)");
  });

  it("sem consultor (has_consultant false): escondida, 9 linhas", async () => {
    vi.mocked(getPushPreferences).mockResolvedValue({ ...NINE, advisor_suggestion: true, has_consultant: false });
    render(<PushNotificationsSettings />);
    await screen.findByText("O que avisar");
    expect(screen.queryByRole("switch", { name: NAME })).toBeNull();
    expect(screen.queryByText(WHEN)).toBeNull();
    expect(screen.getAllByRole("switch")).toHaveLength(10); // 1 do aparelho + 9
  });

  it("sem a informação (servidor antigo, sem has_consultant): escondida", async () => {
    vi.mocked(getPushPreferences).mockResolvedValue({ ...NINE, advisor_suggestion: true });
    render(<PushNotificationsSettings />);
    await screen.findByText("O que avisar");
    expect(screen.queryByRole("switch", { name: NAME })).toBeNull();
  });

  it("com consultor mas sem a chave advisor_suggestion (FE sobe antes do C9): escondida, nunca um interruptor inventado", async () => {
    vi.mocked(getPushPreferences).mockResolvedValue({ ...NINE, has_consultant: true });
    render(<PushNotificationsSettings />);
    await screen.findByText("O que avisar");
    expect(screen.queryByRole("switch", { name: NAME })).toBeNull();
  });

  it("desligar manda só advisor_suggestion; se falhar volta o interruptor e mostra a mensagem de produção (R-NT5)", async () => {
    vi.mocked(getPushPreferences).mockResolvedValue({ ...NINE, advisor_suggestion: true, has_consultant: true });
    vi.mocked(updatePushPreferences).mockResolvedValueOnce({ ...NINE, advisor_suggestion: false, has_consultant: true }).mockRejectedValueOnce(new Error("500"));
    render(<PushNotificationsSettings />);
    const sw = await screen.findByRole("switch", { name: NAME });
    fireEvent.click(sw);
    await waitFor(() => expect(updatePushPreferences).toHaveBeenLastCalledWith({ advisor_suggestion: false }));
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "false"));
    expect(screen.getByRole("switch", { name: NAME })).toBeTruthy(); // a linha continua depois da resposta do PUT
    fireEvent.click(sw);
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível salvar essa escolha agora. Tente de novo.");
    expect(sw).toHaveAttribute("aria-checked", "false");
  });
});
