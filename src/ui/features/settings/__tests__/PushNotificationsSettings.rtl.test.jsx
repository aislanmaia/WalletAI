// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let clientView = { isClientView: false };
vi.mock("../../clientView/clientViewContext.js", async (orig) => ({ ...(await orig()), useClientView: () => clientView }));
vi.mock("../../../../api/push", () => ({ getPushConfig: vi.fn(), getPushPreferences: vi.fn(), updatePushPreferences: vi.fn() }));
vi.mock("../../../../pwa/push.js", () => ({ getPushSupport: vi.fn(), getDeviceState: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn(), subscriptionMatchesKey: vi.fn(() => true) }));
let installSupport = "ios";
vi.mock("../../../../pwa/InstallSheet.jsx", () => ({
  useInstallSupport: () => installSupport,
  InstallSheet: ({ onClose }) => <div data-testid="install-sheet"><button onClick={onClose}>fechar</button></div>,
}));

import { getPushConfig, getPushPreferences, updatePushPreferences } from "../../../../api/push";
import { getDeviceState, getPushSupport, subscribe, subscriptionMatchesKey, unsubscribe } from "../../../../pwa/push.js";
import { PushNotificationsSettings } from "../PushNotificationsSettings.jsx";

const setup = ({ enabled = true, support = "available", sub = null, serviceWorker = true, key = "K" } = {}) => {
  vi.mocked(getPushConfig).mockResolvedValue({ enabled, vapid_public_key: key });
  vi.mocked(getPushSupport).mockReturnValue(support);
  vi.mocked(getDeviceState).mockResolvedValue({ serviceWorker, subscription: sub });
};

beforeEach(() => { clientView = { isClientView: false }; installSupport = "ios"; vi.clearAllMocks(); vi.mocked(getPushPreferences).mockRejectedValue(new Error("404")); vi.mocked(subscriptionMatchesKey).mockReturnValue(true); });
afterEach(cleanup);

describe("PushNotificationsSettings", () => {
  it("is hidden when the backend is off", async () => {
    setup({ enabled: false });
    const { container } = render(<PushNotificationsSettings />);
    await waitFor(() => expect(getPushConfig).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("is hidden in the consultant's client view and does not even ask the backend", () => {
    clientView = { isClientView: true };
    setup();
    const { container } = render(<PushNotificationsSettings />);
    expect(container).toBeEmptyDOMElement();
    expect(getPushConfig).not.toHaveBeenCalled();
  });

  it("shows an off switch and turns on after a successful subscribe", async () => {
    setup();
    vi.mocked(subscribe).mockResolvedValue({ status: "subscribed" });
    render(<PushNotificationsSettings />);
    const sw = await screen.findByRole("switch", { name: "Avisos neste aparelho" });
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Liga as notificações do Fincla neste computador ou celular.")).toBeTruthy();
    expect(screen.getByText("Vale para este aparelho.")).toBeTruthy();
    fireEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "true"));
    expect(subscribe).toHaveBeenCalledWith({ enabled: true, vapid_public_key: "K" });
    expect(screen.getByRole("status")).toHaveTextContent("Avisos ligados neste aparelho");
  });

  it("starts on when this device is already subscribed, and turns off", async () => {
    setup({ sub: { endpoint: "e" } });
    vi.mocked(unsubscribe).mockResolvedValue({ browser: true, backend: true, ok: true });
    render(<PushNotificationsSettings />);
    const sw = await screen.findByRole("switch");
    expect(sw).toHaveAttribute("aria-checked", "true");
    fireEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "false"));
  });

  it("re-reads the real state when turning off fails: still subscribed -> stays on with a message", async () => {
    setup({ sub: { endpoint: "e" } });
    vi.mocked(unsubscribe).mockResolvedValue({ browser: false, backend: true, ok: false });
    render(<PushNotificationsSettings />);
    const sw = await screen.findByRole("switch");
    fireEvent.click(sw);
    expect(await screen.findByRole("status")).toHaveTextContent("Não foi possível desligar");
    expect(sw).toHaveAttribute("aria-checked", "true");
  });

  it("when only the backend call failed, the browser is already unsubscribed: shows off, no error", async () => {
    setup({ sub: { endpoint: "e" } });
    vi.mocked(unsubscribe).mockResolvedValue({ browser: true, backend: false, ok: false });
    render(<PushNotificationsSettings />);
    const sw = await screen.findByRole("switch");
    vi.mocked(getDeviceState).mockResolvedValue({ serviceWorker: true, subscription: null });
    fireEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "false"));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says the browser does not receive notifications when there is no service worker", async () => {
    setup({ serviceWorker: false });
    render(<PushNotificationsSettings />);
    expect(await screen.findByText("Este navegador não recebe notificações.")).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("is hidden when the backend is on but sends no VAPID key", async () => {
    setup({ key: null });
    const { container } = render(<PushNotificationsSettings />);
    await waitFor(() => expect(getPushConfig).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("goes to the blocked state when the person refuses the permission", async () => {
    setup();
    vi.mocked(subscribe).mockResolvedValue({ status: "denied" });
    render(<PushNotificationsSettings />);
    fireEvent.click(await screen.findByRole("switch"));
    expect(await screen.findByText(/estão bloqueadas para o Fincla neste aparelho/)).toBeTruthy();
    expect(screen.getByRole("switch")).toHaveAttribute("aria-disabled", "true");
  });

  it("stays off, with no message, when the prompt is dismissed", async () => {
    setup();
    vi.mocked(subscribe).mockResolvedValue({ status: "dismissed" });
    render(<PushNotificationsSettings />);
    const sw = await screen.findByRole("switch");
    fireEvent.click(sw);
    await waitFor(() => expect(subscribe).toHaveBeenCalled());
    expect(screen.queryByRole("status")).toBeNull();
    expect(sw).toHaveAttribute("aria-checked", "false");
  });

  it("shows the blocked text with a disabled switch when already denied", async () => {
    setup({ support: "denied" });
    render(<PushNotificationsSettings />);
    expect(await screen.findByText("As notificações estão bloqueadas para o Fincla neste aparelho. Libere nas configurações do navegador.")).toBeTruthy();
    expect(screen.getByRole("switch")).toHaveAttribute("aria-disabled", "true");
  });

  it("explains iOS install and opens the install sheet", async () => {
    setup({ support: "ios-needs-install" });
    render(<PushNotificationsSettings />);
    expect(await screen.findByText("No iPhone, os avisos funcionam com o Fincla instalado na tela inicial.")).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Como instalar" }));
    expect(screen.getByTestId("install-sheet")).toBeTruthy();
  });

  it("tells iOS app webviews to open Safari instead of offering the install sheet", async () => {
    installSupport = "none";
    setup({ support: "ios-needs-install" });
    render(<PushNotificationsSettings />);
    expect(await screen.findByText("Abra o Fincla no Safari para instalar e receber avisos.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Como instalar" })).toBeNull();
  });

  it("shows off when the existing subscription was made with an old VAPID key", async () => {
    setup({ sub: { endpoint: "e" } });
    vi.mocked(subscriptionMatchesKey).mockReturnValue(false);
    render(<PushNotificationsSettings />);
    expect(await screen.findByRole("switch")).toHaveAttribute("aria-checked", "false");
  });

  it("says the browser does not receive notifications when unsupported", async () => {
    setup({ support: "unsupported" });
    render(<PushNotificationsSettings />);
    expect(await screen.findByText("Este navegador não recebe notificações.")).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  describe("per-type choices", () => {
    const ALL = { invoice: true, recurring_due: true, budget: true, goal: true, debt: true, weekly_summary: true, idle: true, investment_maturity: true, investment_check: true };
    const NAMES = ["Faturas", "Contas do dia", "Dívidas", "Vencimento de investimentos", "Conferir investimentos", "Orçamentos", "Metas", "Resumo da semana", "Lembrete de registrar"];

    it("renders the nine switches in order from the GET values, with Ana's avatar and the footer", async () => {
      setup();
      vi.mocked(getPushPreferences).mockResolvedValue({ ...ALL, budget: false });
      const { container } = render(<PushNotificationsSettings />);
      await screen.findByText("O que avisar");
      const names = screen.getAllByRole("switch").map((s) => s.getAttribute("aria-label"));
      expect(names).toEqual(["Avisos neste aparelho", ...NAMES]);
      expect(screen.getByRole("switch", { name: "Orçamentos" })).toHaveAttribute("aria-checked", "false");
      expect(screen.getByRole("switch", { name: "Faturas" })).toHaveAttribute("aria-checked", "true");
      expect(screen.getByText("Vale para todos os seus aparelhos.")).toBeTruthy();
      expect(screen.getByText("Chegam às 9h, no máximo 2 por dia.")).toBeTruthy();
      expect(container.querySelector('img[src="/push-icons/ana-192.png"]')).toBeTruthy();
    });

    it("shows the two portfolio rows with the SPEC texts, right after Dívidas, on the surface background (no blue)", async () => {
      setup();
      vi.mocked(getPushPreferences).mockResolvedValue({ ...ALL, investment_check: false });
      render(<PushNotificationsSettings />);
      expect(await screen.findByText("30 dias antes de um investimento de renda fixa vencer e no dia do vencimento.")).toBeTruthy();
      expect(screen.getByText("Quando uma instituição passa um mês sem você conferir o valor.")).toBeTruthy();
      expect(screen.getByRole("switch", { name: "Vencimento de investimentos" })).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("switch", { name: "Conferir investimentos" })).toHaveAttribute("aria-checked", "false");
      const row = screen.getByRole("switch", { name: "Vencimento de investimentos" }).parentElement;
      expect(row.style.background).toBe("rgb(255, 255, 255)");
      expect(screen.queryByText(/Sugestões de quem acompanha/)).toBeNull();
    });

    it("toggling the maturity row PUTs only investment_maturity, both ways", async () => {
      setup();
      vi.mocked(getPushPreferences).mockResolvedValue(ALL);
      vi.mocked(updatePushPreferences).mockResolvedValueOnce({ ...ALL, investment_maturity: false }).mockResolvedValueOnce(ALL);
      render(<PushNotificationsSettings />);
      const sw = await screen.findByRole("switch", { name: "Vencimento de investimentos" });
      fireEvent.click(sw);
      await waitFor(() => expect(updatePushPreferences).toHaveBeenLastCalledWith({ investment_maturity: false }));
      await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "false"));
      fireEvent.click(sw);
      await waitFor(() => expect(updatePushPreferences).toHaveBeenLastCalledWith({ investment_maturity: true }));
      expect(updatePushPreferences).toHaveBeenCalledTimes(2);
    });

    it("a failed save of the check row puts the switch back and shows the production message", async () => {
      setup();
      vi.mocked(getPushPreferences).mockResolvedValue(ALL);
      vi.mocked(updatePushPreferences).mockRejectedValue(new Error("500"));
      render(<PushNotificationsSettings />);
      fireEvent.click(await screen.findByRole("switch", { name: "Conferir investimentos" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível salvar essa escolha agora. Tente de novo.");
      expect(screen.getByRole("switch", { name: "Conferir investimentos" })).toHaveAttribute("aria-checked", "true");
    });

    it("is visible while the device switch is off and when the browser cannot receive push", async () => {
      setup({ support: "unsupported" });
      vi.mocked(getPushPreferences).mockResolvedValue(ALL);
      render(<PushNotificationsSettings />);
      expect(await screen.findByRole("switch", { name: "Metas" })).toBeTruthy();
      expect(screen.getByText("Este navegador não recebe notificações.")).toBeTruthy();
    });

    it("sends only the toggled key and keeps the server's full answer", async () => {
      setup();
      vi.mocked(getPushPreferences).mockResolvedValue(ALL);
      vi.mocked(updatePushPreferences).mockResolvedValue({ ...ALL, goal: false });
      render(<PushNotificationsSettings />);
      const sw = await screen.findByRole("switch", { name: "Metas" });
      fireEvent.click(sw);
      expect(sw).toHaveAttribute("aria-checked", "false"); // optimistic
      await waitFor(() => expect(updatePushPreferences).toHaveBeenCalledWith({ goal: false }));
      expect(screen.getByRole("switch", { name: "Metas" })).toHaveAttribute("aria-checked", "false");
    });

    it("rolls back and shows a message when saving fails", async () => {
      setup();
      vi.mocked(getPushPreferences).mockResolvedValue(ALL);
      vi.mocked(updatePushPreferences).mockRejectedValue(new Error("500"));
      render(<PushNotificationsSettings />);
      const sw = await screen.findByRole("switch", { name: "Resumo da semana" });
      fireEvent.click(sw);
      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível salvar essa escolha"));
      expect(screen.getByRole("switch", { name: "Resumo da semana" })).toHaveAttribute("aria-checked", "true");
    });

    it("hides the whole list when GET fails (older backend), keeping the device switch", async () => {
      setup();
      render(<PushNotificationsSettings />);
      await screen.findByRole("switch", { name: "Avisos neste aparelho" });
      await waitFor(() => expect(getPushPreferences).toHaveBeenCalled());
      expect(screen.queryByText("O que avisar")).toBeNull();
      expect(screen.getAllByRole("switch")).toHaveLength(1);
    });

    it("does not ask for preferences in the consultant's client view", () => {
      clientView = { isClientView: true };
      setup();
      render(<PushNotificationsSettings />);
      expect(getPushPreferences).not.toHaveBeenCalled();
    });
  });
});
