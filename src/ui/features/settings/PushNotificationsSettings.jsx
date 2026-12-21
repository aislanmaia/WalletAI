import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";

import { getPushConfig, getPushPreferences, updatePushPreferences } from "../../../api/push";
import { InstallSheet, useInstallSupport } from "../../../pwa/InstallSheet.jsx";
import { getDeviceState, getPushSupport, subscribe, subscriptionMatchesKey, unsubscribe } from "../../../pwa/push.js";
import { Switch } from "../../components/Switch.jsx";
import { useClientView } from "../clientView/clientViewContext.js";
import { RADIUS, SPACE, T } from "../../tokens";
import { SectionCard, SectionHeader } from "./SectionCard.jsx";
import { G, TYPE } from "../../typography";

const COPY = {
  title: "Avisos neste aparelho",
  sub: "Liga as notificações do Fincla neste computador ou celular.",
  device: "Vale para este aparelho.",
  typesTitle: "O que avisar",
  typesSub: "Vale para todos os seus aparelhos.",
  typesFooter: "Chegam às 9h, no máximo 2 por dia.",
  failPref: "Não foi possível salvar essa escolha agora. Tente de novo.",
  denied: "As notificações estão bloqueadas para o Fincla neste aparelho. Libere nas configurações do navegador.",
  iosWebview: "Abra o Fincla no Safari para instalar e receber avisos.",
  iosInstall: "No iPhone, os avisos funcionam com o Fincla instalado na tela inicial.",
  unsupported: "Este navegador não recebe notificações.",
  on: "Avisos ligados neste aparelho",
  failOn: "Não foi possível ligar os avisos agora. Tente de novo.",
  failOff: "Não foi possível desligar os avisos agora. Tente de novo.",
};

export const ANA_ICON = "/push-icons/ana-192.png";

const TYPES = [
  { key: "invoice", name: "Faturas", when: "3 dias antes, no dia do vencimento e se atrasar." },
  { key: "recurring_due", name: "Contas do dia", when: "Quando uma conta fixa vence hoje e ainda não foi paga." },
  { key: "debt", name: "Dívidas", when: "3 dias antes da parcela, no dia e se não confirmar; e quando o saldo fica 2 meses sem atualizar." },
  { key: "investment_maturity", name: "Vencimento de investimentos", when: "30 dias antes de um investimento de renda fixa vencer e no dia do vencimento." },
  { key: "investment_check", name: "Conferir investimentos", when: "Quando uma instituição passa um mês sem você conferir o valor." },
  { key: "advisor_suggestion", name: "Sugestões de quem acompanha suas finanças", when: "Quando quem acompanha suas finanças manda uma sugestão de investimento; tocar leva direto ao cartão.", needsConsultant: true },
  { key: "budget", name: "Orçamentos", when: "Ao chegar em 80% e ao estourar." },
  { key: "goal", name: "Metas", when: "7 dias antes do prazo e quando você atingir." },
  { key: "weekly_summary", name: "Resumo da semana", when: "Aos domingos: quanto gastou e a maior categoria." },
  { key: "idle", name: "Lembrete de registrar", when: "Depois de 3 dias sem lançamentos, no máximo 1 vez por semana." },
];

/** R-NT2: NT3 só aparece para quem tem consultor vinculado (`has_consultant`) e só se o servidor já manda a chave; sem a informação, esconde. */
const visibleType = (type, prefs) => !type.needsConsultant || (prefs?.has_consultant === true && typeof prefs?.[type.key] === "boolean");

const note = { ...G, ...TYPE.support, color: T.inkMid, margin: 0 };

/**
 * Bloco "Notificações" do Perfil (aba Conta). O liga/desliga é POR APARELHO: é a assinatura push do navegador.
 * Some quando o backend está desligado e na visão de cliente do consultor.
 */
export function PushNotificationsSettings() {
  const { isClientView } = useClientView();
  const installSupport = useInstallSupport();
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState(null);
  const [support, setSupport] = useState("unsupported");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [prefs, setPrefs] = useState(null);
  const [prefMessage, setPrefMessage] = useState("");
  const [savingKeys, setSavingKeys] = useState({});

  useEffect(() => {
    if (isClientView) return undefined;
    let alive = true;
    (async () => {
      try {
        const loaded = await getPushConfig();
        if (!alive) return;
        if (!loaded.enabled || !loaded.vapid_public_key) return;
        let current = getPushSupport();
        const device = current === "available" || current === "denied" ? await getDeviceState() : null;
        if (!alive) return;
        // Sem service worker pronto (nem em 3 s) o navegador não recebe push.
        if (device && !device.serviceWorker) current = "unsupported";
        const sub = device?.subscription ?? null;
        setSupport(current);
        setSubscribed(Boolean(sub) && current === "available" && subscriptionMatchesKey(sub, loaded.vapid_public_key));
        setConfig(loaded);
        setReady(true);
        // Backend antigo (404) ou falha: sem lista, nada de interruptores inventados.
        getPushPreferences().then((p) => { if (alive) setPrefs(p); }).catch(() => {});
      } catch {
        /* sem configuração, sem bloco */
      }
    })();
    return () => { alive = false; };
  }, [isClientView]);

  const toggle = useCallback(async (next) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    if (next) {
      const result = await subscribe(config);
      if (result.status === "subscribed") {
        setSubscribed(true);
        setMessage(COPY.on);
      } else if (result.status === "denied") {
        setSupport("denied");
      } else if (result.status !== "dismissed") {
        setMessage(COPY.failOn);
      }
    } else {
      const result = await unsubscribe();
      if (result.ok) {
        setSubscribed(false);
      } else {
        // Mostra o estado real: se o navegador já largou a assinatura, está desligado (o backend limpa no 410).
        const { subscription } = await getDeviceState();
        const still = Boolean(subscription) && subscriptionMatchesKey(subscription, config.vapid_public_key);
        setSubscribed(still);
        if (still) setMessage(COPY.failOff);
      }
    }
    setBusy(false);
  }, [busy, config]);

  const togglePref = useCallback(async (key, next) => {
    if (savingKeys[key]) return;
    setSavingKeys((s) => ({ ...s, [key]: true }));
    setPrefMessage("");
    setPrefs((p) => ({ ...p, [key]: next }));
    try {
      const saved = await updatePushPreferences({ [key]: next });
      setPrefs(saved);
    } catch {
      setPrefs((p) => ({ ...p, [key]: !next }));
      setPrefMessage(COPY.failPref);
    }
    setSavingKeys((s) => ({ ...s, [key]: false }));
  }, [savingKeys]);

  if (isClientView || !ready || !config) return null;

  let control = null;
  let extra = null;
  if (support === "available" || support === "denied") {
    control = <Switch checked={subscribed && support === "available"} onChange={toggle} ariaLabel={COPY.title} disabled={support === "denied" || busy} />;
    if (support === "denied") extra = <p style={note}>{COPY.denied}</p>;
  } else if (support === "ios-needs-install") {
    // "none" no iOS = webview de app (Instagram, WhatsApp...): não há "Adicionar à Tela de Início" lá.
    extra = installSupport === "none" ? <p style={note}>{COPY.iosWebview}</p> : (
      <>
        <p style={note}>{COPY.iosInstall}</p>
        <button type="button" onClick={() => setSheetOpen(true)}
          style={{ ...G, ...TYPE.buttonSm, alignSelf: "flex-start", minHeight: 44, padding: `0 ${SPACE[16]}px`, background: "none", color: T.ink, border: `1px solid ${T.border}`, borderRadius: RADIUS.chip, cursor: "pointer" }}>
          Como instalar
        </button>
      </>
    );
  } else {
    extra = <p style={note}>{COPY.unsupported}</p>;
  }

  return (
    <SectionCard>
      <SectionHeader icon={<Bell size={16} color={T.blue} />} title="Notificações" />
      <div style={{ padding: "16px 24px", display: "flex", flexDirection: "column", gap: SPACE[12] }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12] }}>
          <img src={ANA_ICON} alt="" width={40} height={40} style={{ width: 40, height: 40, borderRadius: "50%", flex: "none", objectFit: "cover" }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ ...G, ...TYPE.rowName, color: T.ink }}>{COPY.title}</div>
            <div style={{ ...G, ...TYPE.support, color: T.inkMid }}>{COPY.sub}</div>
          </div>
          {control}
        </div>
        {extra}
        {control && <p style={{ ...note, color: T.inkLight }}>{COPY.device}</p>}
        {message && <p role="status" style={note}>{message}</p>}
      </div>
      {prefs && (
        <div style={{ borderTop: `1px solid ${T.border}` }}>
          <div style={{ padding: "14px 24px 4px" }}>
            <h3 style={{ ...G, ...TYPE.rowName, fontWeight: 700, color: T.ink, margin: 0 }}>{COPY.typesTitle}</h3>
            <p style={{ ...note, color: T.inkMid }}>{COPY.typesSub}</p>
          </div>
          {TYPES.filter((t) => visibleType(t, prefs)).map((t) => (
            <div key={t.key} style={{ padding: "12px 24px", display: "flex", alignItems: "center", gap: SPACE[16], background: T.surface, borderTop: `1px solid ${T.border}` }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ ...G, ...TYPE.rowName, color: T.ink }}>{t.name}</div>
                <div style={{ ...G, ...TYPE.support, color: T.inkMid }}>{t.when}</div>
              </div>
              <Switch checked={prefs[t.key]} onChange={(next) => togglePref(t.key, next)} ariaLabel={t.name} disabled={Boolean(savingKeys[t.key])} />
            </div>
          ))}
          {prefMessage && <p role="alert" style={{ ...note, padding: "0 24px 8px" }}>{prefMessage}</p>}
          <p style={{ ...note, padding: "12px 24px 16px", borderTop: `1px solid ${T.border}` }}>{COPY.typesFooter}</p>
        </div>
      )}
      {sheetOpen && <InstallSheet support={installSupport === "ios-browser" ? "ios-browser" : "ios"} onClose={() => setSheetOpen(false)} />}
    </SectionCard>
  );
}
