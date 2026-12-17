import { Eye, Pencil } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { decideOAuthConsent, getOAuthConsent, oauthConsentErrorCode } from "../../api/oauthConsent";
import { ON_DARK, PILL_PAD, RADIUS, SPACE, T, TOUCH_TARGET } from "../tokens.js";
import { G, S, TYPE } from "../typography.js";
import { useIsNarrow } from "../useIsNarrow.js";

/**
 * Tela de consentimento do conector MCP (`/oauth/consent?req=<id>`). Página de passagem: sem
 * sidebar nem barra de baixo. Painel escuro explicativo à esquerda e formulário à direita
 * (celular: cabeçalho escuro em cima, formulário rolando e ações fixas embaixo).
 *
 * O servidor monta `redirect_url` a partir da URI registrada do app; aqui só se navega até ela.
 */

/** Endereço dos termos do conector (a confirmar com o Owner — ver PR). */
export const CONNECTOR_TERMS_URL = "https://fincla.com/termos-do-conector";

const MONO = { fontFamily: "'Geist Mono', ui-monospace, monospace" };

// Medidas da prancha (ConsentB) que a escala SPACE/SIZE não cobre.
const PAD_X = 48; // tokens-ok: margem lateral do painel da prancha
const PAD_Y = 40; // tokens-ok: margem vertical do painel da prancha
const GAP_BLOCK = 26; // tokens-ok: respiro entre blocos do formulário
const GAP_PANEL = 32; // tokens-ok: respiro entre blocos do painel escuro
const GAP_STEPS = 18; // tokens-ok: respiro entre os passos
const STEP_DOT = 28; // tokens-ok: bolinha numerada
const FORM_MAX = 760; // tokens-ok: largura máxima do formulário
const CTA_H = 46; // tokens-ok: altura dos botões no computador
const CTA_H_MOBILE = 50; // tokens-ok: altura dos botões no celular
const SAFE_BOTTOM = "max(28px, env(safe-area-inset-bottom))"; // tokens-ok: área segura da barra de ações

const ICON = 20; // tokens-ok: ícones dos cartões de permissão da prancha
const HEAVY = { fontWeight: 800 }; // tokens-ok: peso dos títulos da prancha
const LIGHT = { fontWeight: 400 }; // tokens-ok: serifa de acento da prancha
const SEMI = { fontWeight: 600 }; // tokens-ok: nome da organização
const CHIP_PAD_SM = "4px 10px 4px 4px"; // tokens-ok: pílula do app no celular
const CHIP_PAD = "6px 12px 6px 6px"; // tokens-ok: pílula do app no computador
const AVATAR_SM = 22; // tokens-ok: avatar da pílula no celular
const AVATAR = 26; // tokens-ok: avatar da pílula no computador
const META_12 = { fontSize: 12 }; // tokens-ok: texto da permissão
const META_13 = { fontSize: 13 }; // tokens-ok: texto da permissão no celular
const TITLE_TIGHT = { letterSpacing: "-0.02em" }; // tokens-ok: título da prancha

const ROLE_LABEL = { owner: "dono", member: "membro" };

const ERROR_VIEWS = {
  consent_request_not_found: {
    tag: "Pedido vencido",
    tone: "amber",
    title: "Link inválido",
    text: "Por segurança, o pedido de conexão vale 10 minutos. Volte ao aplicativo e clique em conectar de novo.",
  },
  missing_req: {
    tag: "Pedido vencido",
    tone: "amber",
    title: "Link inválido",
    text: "Por segurança, o pedido de conexão vale 10 minutos. Volte ao aplicativo e clique em conectar de novo.",
  },
  consent_request_expired: {
    tag: "Pedido vencido",
    tone: "amber",
    title: "Este pedido expirou",
    text: "Por segurança, o pedido de conexão vale 10 minutos. Volte ao aplicativo e clique em conectar de novo.",
  },
  consent_request_already_decided: {
    tag: "Já respondido",
    tone: "gray",
    title: "Este pedido já foi respondido",
    text: "Cada pedido de conexão vale para uma resposta só. Se ainda quiser conectar, volte ao aplicativo e comece de novo.",
  },
  consent_no_eligible_organization: {
    tag: "Nada para compartilhar",
    tone: "gray",
    title: "Você não tem organização para conectar",
    text: "Só dá para conectar organizações em que você é dono ou membro, ou a carteira de clientes de quem atende como consultor. Não encontramos nenhuma delas na sua conta.",
  },
  consent_scope_not_allowed: {
    tag: "Ainda não disponível",
    tone: "gray",
    title: "Este pedido pede mais do que o Fincla permite hoje",
    text: "Escrever só vale para as suas organizações, nunca para a carteira de clientes. Volte ao aplicativo e tente de novo, pedindo só leitura para a carteira.",
  },
  generic: {
    tag: "Algo deu errado",
    tone: "red",
    title: "Não foi possível carregar o pedido",
    text: "Confira sua conexão com a internet e tente de novo. Se continuar assim, volte ao aplicativo e comece a conexão outra vez.",
    retry: true,
  },
};

const TAG_TONES = {
  amber: { color: T.amberInk, background: T.amberLight },
  red: { color: T.redDeep, background: T.redLight },
  gray: { color: T.inkMid, background: T.grayLight },
  blue: { color: T.blueDeep, background: T.blueLight },
};

function viewForError(error) {
  return ERROR_VIEWS[oauthConsentErrorCode(error)] ?? ERROR_VIEWS.generic;
}

/** Quebra palavras longas (nome do app e domínio vêm do cadastro do app, fora do nosso controle). */
const WRAP = { overflowWrap: "anywhere", minWidth: 0 };

function Frame({ children }) {
  return (
    <main
      className="fincla-scroll"
      style={{
        ...G,
        height: "100%",
        overflowY: "auto",
        boxSizing: "border-box",
        background: T.bg,
        color: T.ink,
        display: "flex",
        justifyContent: "center",
        alignItems: "safe center",
        padding: SPACE[24],
      }}
    >
      {children}
    </main>
  );
}

function StateCard({ view, returnLabel, onRetry }) {
  const tone = TAG_TONES[view.tone] ?? TAG_TONES.gray;
  return (
    <Frame>
      <section
        role={view.tone === "red" ? "alert" : "status"}
        style={{
          width: "100%",
          maxWidth: 440, // tokens-ok: largura do cartão de estado da prancha
          boxSizing: "border-box",
          background: T.surface,
          border: `1px solid ${T.border}`,
          borderRadius: RADIUS.card,
          padding: SPACE[24],
          display: "flex",
          flexDirection: "column",
          gap: SPACE[12],
        }}
      >
        <span style={{ ...TYPE.chipLabel, alignSelf: "flex-start", borderRadius: RADIUS.pill, padding: PILL_PAD, ...tone }}>{view.tag}</span>
        <h1 style={{ ...TYPE.drawerTitle, margin: 0, ...WRAP }}>{view.title}</h1>
        <p style={{ ...TYPE.rowText, margin: 0, color: T.inkLight }}>{view.text}</p>
        <div style={{ display: "flex", gap: SPACE[8], flexWrap: "wrap", marginTop: SPACE[8] }}>
          {view.retry && onRetry ? <ActionButton primary onClick={onRetry}>Tentar de novo</ActionButton> : null}
          {returnLabel ? <ActionButton primary={!view.retry} href={returnLabel.href}>{returnLabel.text}</ActionButton> : null}
        </div>
      </section>
    </Frame>
  );
}

function ActionButton({ primary, href, onClick, children }) {
  const style = {
    ...TYPE.button,
    height: TOUCH_TARGET,
    padding: `0 ${SPACE[16]}px`,
    display: "inline-flex",
    alignItems: "center",
    borderRadius: RADIUS.controlSm,
    border: `1.5px solid ${primary ? T.ink : T.border}`,
    background: primary ? T.ink : T.surface,
    color: primary ? T.surface : T.inkMid,
    textDecoration: "none",
    cursor: "pointer",
    boxSizing: "border-box",
  };
  if (href) return <a href={href} style={style}>{children}</a>;
  return <button type="button" onClick={onClick} style={style}>{children}</button>;
}

function AppChip({ name, domain, narrow }) {
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  if (narrow) {
    return (
      <div style={{ display: "inline-flex", alignItems: "center", gap: SPACE[6], padding: CHIP_PAD_SM, borderRadius: RADIUS.pill, background: ON_DARK.decoA, maxWidth: "70%" }}>
        <span aria-hidden="true" style={{ ...TYPE.captionStrong, flexShrink: 0, width: AVATAR_SM, height: AVATAR_SM, borderRadius: RADIUS.pill, background: T.darkText, color: T.darkBg, display: "flex", alignItems: "center", justifyContent: "center" }}>{initial}</span>
        <span style={{ ...TYPE.rowMeta, ...MONO, color: T.darkText, ...WRAP }}>volta para {domain}</span>
      </div>
    );
  }
  return (
    <div style={{ display: "inline-flex", alignSelf: "flex-start", alignItems: "center", gap: SPACE[8], padding: CHIP_PAD, border: `1px solid ${T.border}`, borderRadius: RADIUS.pill, maxWidth: "100%", boxSizing: "border-box" }}>
      <span aria-hidden="true" style={{ ...TYPE.chipLabel, flexShrink: 0, width: AVATAR, height: AVATAR, borderRadius: RADIUS.pill, background: T.grayLight, color: T.inkMid, display: "flex", alignItems: "center", justifyContent: "center" }}>{initial}</span>
      <span style={{ ...TYPE.chipValue, ...WRAP }}>{name}</span>
      <span style={{ ...TYPE.rowMeta, color: T.inkGhost, flexShrink: 0 }}>volta para</span>
      <span style={{ ...TYPE.rowMeta, ...MONO, color: T.ink, ...WRAP }}>{domain}</span>
    </div>
  );
}

function ExplainerPanel({ name, wantsWrite }) {
  const steps = [
    "Você escolhe quais organizações ele enxerga.",
    wantsWrite ? "Ele lê por padrão. Só cria ou edita se você liberar." : "Ele só lê. Não cria, não edita, não apaga.",
    "Você desliga quando quiser em Meu Perfil → Integrações, e o acesso para na hora.",
  ];
  return (
    <aside
      className="fincla-scroll"
      style={{ flex: "1 1 380px", minWidth: 0, overflowY: "auto", boxSizing: "border-box", background: T.darkBg, color: T.darkText, padding: `${PAD_Y}px ${PAD_X}px`, display: "flex", flexDirection: "column", gap: GAP_PANEL }}
    >
      <div style={{ ...TYPE.drawerTitle, ...HEAVY, color: T.surface }}>Fincla</div>
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[12] }}>
        <h2 style={{ ...TYPE.screenTitle, margin: 0, ...HEAVY, color: T.surface, ...WRAP }}>
          Converse com o {name}<br />sobre o seu <span style={{ ...S, ...LIGHT, color: T.darkPurple }}>dinheiro</span>
        </h2>
        <p style={{ ...TYPE.lead, margin: 0, color: T.darkMuted }}>
          Ele lê seus números no Fincla para responder perguntas como "onde gastei mais este mês?" ou "quanto falta da fatura do cartão?".
        </p>
      </div>
      <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: GAP_STEPS }}>
        {steps.map((text, i) => (
          <li key={text} style={{ display: "flex", gap: SPACE[14], alignItems: "flex-start" }}>
            <span aria-hidden="true" style={{ ...TYPE.stateTag, flexShrink: 0, width: STEP_DOT, height: STEP_DOT, borderRadius: RADIUS.pill, background: ON_DARK.decoA, display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>
            <span style={{ ...TYPE.rowText, color: T.darkText }}>{text}</span>
          </li>
        ))}
      </ol>
      <p style={{ ...TYPE.support, margin: "auto 0 0", color: T.darkMuted }}>Senha, cartão de pagamento e assinatura nunca são compartilhados.</p>
    </aside>
  );
}

function OrgRow({ org, checked, onToggle, narrow, last, metaOverride }) {
  const role = ROLE_LABEL[org.role] ?? org.role ?? "";
  const meta = metaOverride ? metaOverride : narrow ? role.charAt(0).toUpperCase() + role.slice(1) : `Você é ${role}`;
  return (
    <label
      style={{
        minHeight: narrow ? 60 : undefined, // tokens-ok: altura da linha no celular, da prancha
        boxSizing: "border-box",
        display: "flex",
        alignItems: "center",
        gap: narrow ? SPACE[12] : SPACE[14],
        padding: narrow ? `${SPACE[10]}px ${SPACE[16]}px` : `${SPACE[12]}px ${GAP_STEPS}px`,
        borderBottom: last ? "none" : `1px solid ${T.border}`,
        cursor: "pointer",
      }}
    >
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: SPACE[2] }}>
        <span style={{ ...(narrow ? TYPE.rowTextSheet : TYPE.rowName), ...SEMI, ...WRAP }}>{org.name}</span>
        <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{meta}</span>
      </span>
      <input
        type="checkbox"
        role={narrow ? undefined : "switch"}
        checked={checked}
        onChange={() => onToggle(org.id)}
        aria-label={`Incluir ${org.name}`}
        style={{ width: narrow ? 22 : 20, height: narrow ? 22 : 20, accentColor: T.blue, margin: 0, flexShrink: 0 }} // tokens-ok: caixa de seleção da prancha
      />
    </label>
  );
}

function SectionTitle({ children }) {
  return <h3 style={{ ...TYPE.drawerSubtitle, fontSize: 15, margin: 0 }}>{children}</h3>; // tokens-ok: título de seção da prancha (15)
}

function PermissionBlock({ narrow, wantsWrite, allowWrite, onToggleWrite, disabled, portfolioOn }) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>
      <SectionTitle>Permissão</SectionTitle>
      <div style={{ display: "flex", alignItems: "center", gap: SPACE[12], padding: `${SPACE[14]}px ${narrow ? SPACE[16] : GAP_STEPS}px`, border: `1.5px solid ${T.ink}`, borderRadius: RADIUS.panel }}>
        {narrow ? null : <Eye size={ICON} color={T.ink} aria-hidden="true" style={{ flexShrink: 0 }} />}
        <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: narrow ? SPACE[4] : SPACE[2] }}>
          <span style={{ ...TYPE.rowName }}>Só ver</span>
          <span style={{ ...TYPE.note, color: T.inkLight, ...(narrow ? META_13 : META_12) }}>Contas, saldos, cartões, faturas, lançamentos, dívidas, orçamentos e metas</span>
        </span>
      </div>
      {wantsWrite ? (
        <label style={{ display: "flex", alignItems: "center", gap: SPACE[12], padding: `${SPACE[14]}px ${narrow ? SPACE[16] : GAP_STEPS}px`, border: `${allowWrite && !portfolioOn ? 1.5 : 1}px solid ${allowWrite && !portfolioOn ? T.ink : T.border}`, borderRadius: RADIUS.panel, cursor: portfolioOn ? "not-allowed" : "pointer" }}>
          {narrow ? null : <Pencil size={ICON} color={allowWrite && !portfolioOn ? T.ink : T.inkGhost} aria-hidden="true" style={{ flexShrink: 0 }} />}
          <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: narrow ? SPACE[4] : SPACE[2] }}>
            <span style={{ ...TYPE.rowName }}>Criar e editar lançamentos</span>
            <span style={{ ...TYPE.note, color: T.inkLight, ...(narrow ? META_13 : META_12) }}>O app poderá registrar e corrigir lançamentos, dívidas, orçamentos e metas. Tudo fica marcado e pode ser desfeito em Meu Perfil → Integrações.</span>
            {portfolioOn ? <span style={{ ...TYPE.note, color: T.inkGhost }}>A carteira é só leitura</span> : null}
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={allowWrite && !portfolioOn}
            disabled={disabled || portfolioOn}
            onChange={(e) => onToggleWrite(e.target.checked)}
            aria-label="Criar e editar lançamentos"
            style={{ width: narrow ? 22 : 20, height: narrow ? 22 : 20, accentColor: T.blue, margin: 0, flexShrink: 0 }} // tokens-ok: caixa de seleção da prancha
          />
        </label>
      ) : (
        <div style={{ ...TYPE.support, display: "flex", alignItems: "center", gap: SPACE[12], padding: `${SPACE[12]}px ${narrow ? SPACE[16] : GAP_STEPS}px`, border: `1px dashed ${T.borderHov}`, borderRadius: RADIUS.panel, color: T.inkGhost }}>
          {narrow ? null : <Pencil size={ICON} color={T.inkFaint} aria-hidden="true" style={{ flexShrink: 0 }} />}
          <span style={{ flex: 1, minWidth: 0 }}>Criar e editar lançamentos — este app pediu só leitura</span>
        </div>
      )}
    </section>
  );
}

export function OAuthConsentPage({ req, session }) {
  const narrow = useIsNarrow(760);
  const [phase, setPhase] = useState(req ? "loading" : "error"); // loading | form | error | leaving
  const [consent, setConsent] = useState(null);
  const [errorView, setErrorView] = useState(req ? null : ERROR_VIEWS.missing_req);
  const [selected, setSelected] = useState([]);
  const [allowWrite, setAllowWrite] = useState(false);
  const [portfolio, setPortfolio] = useState(false);
  const [termsOk, setTermsOk] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [leaving, setLeaving] = useState(null); // { url, decision }
  const submittingRef = useRef(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const load = useCallback(async () => {
    if (!req) {
      setErrorView(ERROR_VIEWS.missing_req);
      setPhase("error");
      return;
    }
    setPhase("loading");
    try {
      const data = await getOAuthConsent(req);
      if (!aliveRef.current) return;
      setConsent(data);
      setSelected(data.organizations.length > 0 ? [data.organizations[0].id] : []);
      setPhase("form");
    } catch (error) {
      if (!aliveRef.current) return;
      setErrorView(viewForError(error));
      setPhase("error");
    }
  }, [req]);

  useEffect(() => { load(); }, [load]);

  const toggle = (id) => setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));

  const decide = async (decision) => {
    if (submittingRef.current || !consent) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError("");
    try {
      const body = decision === "allow"
        ? { req: consent.req, decision, organization_ids: selected, accepted_terms_version: consent.terms_version, allow_write: wantsWrite && allowWrite && !portfolio, portfolio_scope: canPortfolio && portfolio }
        : { req: consent.req, decision };
      const { redirect_url: url } = await decideOAuthConsent(body);
      if (!aliveRef.current) return;
      setLeaving({ url, decision });
      setPhase("leaving");
      window.location.assign(url);
      // Segue "enviando" de propósito: a página vai embora; reabilitar os botões permitiria uma segunda decisão.
    } catch (error) {
      submittingRef.current = false;
      if (!aliveRef.current) return;
      setSubmitting(false);
      if (oauthConsentErrorCode(error)) {
        setErrorView(viewForError(error));
        setPhase("error");
      } else {
        setSubmitError("Não foi possível concluir agora. Confira sua conexão e tente de novo.");
      }
    }
  };

  if (phase === "loading") {
    return (
      <Frame>
        <p role="status" style={{ ...TYPE.rowText, margin: 0, color: T.inkLight }}>Carregando o pedido de conexão…</p>
      </Frame>
    );
  }

  if (phase === "error") {
    // Sem o pedido carregado não há domínio de retorno: o caminho de volta é o próprio Fincla.
    return <StateCard view={errorView ?? ERROR_VIEWS.generic} onRetry={req ? load : null} returnLabel={{ href: "/dashboard", text: "Ir para o Fincla" }} />;
  }

  if (phase === "leaving" && leaving) {
    const denied = leaving.decision === "deny";
    return (
      <StateCard
        view={{
          tag: denied ? "Pedido cancelado" : "Depois de Permitir",
          tone: "blue",
          title: denied ? `Voltando para ${consent.return_domain}…` : `Pronto! Voltando para ${consent.client_name}…`,
          text: "Se a página não abrir sozinha em alguns segundos, toque no botão.",
        }}
        returnLabel={{ href: leaving.url, text: `Abrir ${consent.return_domain}` }}
      />
    );
  }

  const orgs = consent.organizations;
  // The backend always offers write (opt-in) even when the app asked only to read; old backends: fall back to the asked scopes.
  const wantsWrite = consent.write_available ?? consent.scopes.includes("fincla.write");
  const canPortfolio = consent.can_choose_portfolio === true;
  const hasScope = selected.length > 0 || (canPortfolio && portfolio);
  const canAllow = hasScope && termsOk && !submitting;
  const clients = consent.portfolio_clients_count ?? 0;
  const email = session?.user?.email;
  const name = consent.client_name;
  const domain = consent.return_domain;
  const ctaH = narrow ? CTA_H_MOBILE : CTA_H;
  const buttonBase = { ...(narrow ? TYPE.buttonMobile : TYPE.button), height: ctaH, boxSizing: "border-box", borderRadius: narrow ? RADIUS.control : RADIUS.controlSm, cursor: submitting ? "not-allowed" : "pointer" };

  const termsRow = (
    <label style={{ ...(narrow ? TYPE.rowText : TYPE.support), display: "flex", alignItems: "flex-start", gap: narrow ? SPACE[12] : SPACE[10], color: T.inkMid }}>
      <input
        type="checkbox"
        checked={termsOk}
        onChange={(e) => setTermsOk(e.target.checked)}
        style={{ width: narrow ? 20 : 18, height: narrow ? 20 : 18, accentColor: T.ink, margin: "1px 0 0", flexShrink: 0 }} // tokens-ok: caixa de seleção da prancha
      />
      <span>
        Li e concordo com os{" "}
        <a href={CONNECTOR_TERMS_URL} target="_blank" rel="noopener noreferrer" style={{ color: T.blue, textDecoration: "none" }}>termos do conector</a>.
      </span>
    </label>
  );

  const account = email ? (
    <span style={{ ...TYPE.support, color: narrow ? T.inkGhost : T.inkLight }}>
      {narrow ? "Entrou como " : ""}{email} ·{" "}
      <button type="button" onClick={() => session?.signOut?.()} style={{ ...TYPE.support, border: 0, background: "none", padding: 0, color: T.blue, cursor: "pointer" }}>Trocar</button>
    </span>
  ) : null;

  const orgList = (
    <section style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>
      <SectionTitle>Organizações</SectionTitle>
      <div style={{ border: `1px solid ${T.border}`, borderRadius: RADIUS.panel, overflow: "hidden" }}>
        {orgs.map((org, i) => (
          <OrgRow key={org.id} org={org} checked={selected.includes(org.id)} onToggle={toggle} narrow={narrow} last={!canPortfolio && i === orgs.length - 1} />
        ))}
        {canPortfolio ? (
          <OrgRow
            org={{ id: "portfolio", name: `Minha carteira de clientes (${clients} ${clients === 1 ? "cliente" : "clientes"})` }}
            metaOverride="O app vê os clientes que você atende, só para leitura"
            checked={portfolio}
            onToggle={() => { setPortfolio((v) => !v); setAllowWrite(false); }}
            narrow={narrow}
            last
          />
        ) : null}
      </div>
    </section>
  );

  const actions = (
    <>
      {submitError ? <p role="alert" style={{ ...TYPE.support, margin: 0, color: T.redDeep, width: "100%" }}>{submitError}</p> : null}
      <button
        type="button"
        disabled={submitting}
        onClick={() => decide("deny")}
        style={{ ...buttonBase, flex: narrow ? 1 : undefined, padding: `0 ${narrow ? SPACE[16] : SPACE[20]}px`, border: `1.5px solid ${T.border}`, background: T.surface, color: T.inkMid }}
      >
        Cancelar
      </button>
      <button
        type="button"
        disabled={!canAllow}
        onClick={() => decide("allow")}
        style={{ ...buttonBase, flex: narrow ? 2 : undefined, padding: `0 ${narrow ? SPACE[16] : SPACE[28]}px`, border: `1.5px solid ${canAllow ? T.ink : T.inkFaint}`, background: canAllow ? T.ink : T.inkFaint, color: T.surface, cursor: canAllow ? "pointer" : "not-allowed" }}
      >
        {narrow ? "Permitir" : `Permitir e voltar ao ${name}`}
      </button>
    </>
  );

  const hint = !submitting && (!hasScope || !termsOk)
    ? <p style={{ ...TYPE.note, margin: 0, color: T.inkGhost, width: "100%", textAlign: narrow ? "left" : "right" }}>{!hasScope ? (canPortfolio ? "Marque ao menos uma organização ou a carteira para permitir." : "Marque ao menos uma organização para permitir.") : "Aceite os termos do conector para permitir."}</p>
    : null;

  if (narrow) {
    return (
      <div style={{ ...G, height: "100%", display: "flex", flexDirection: "column", background: T.surface, color: T.ink }}>
        <div className="fincla-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          <header style={{ background: T.darkBg, color: T.darkText, padding: `max(${SPACE[20]}px, env(safe-area-inset-top)) ${SPACE[16]}px ${SPACE[24]}px`, display: "flex", flexDirection: "column", gap: SPACE[14] }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[8] }}>
              <div style={{ ...TYPE.sheetTitle, ...HEAVY, color: T.surface }}>Fincla</div>
              <AppChip name={name} domain={domain} narrow />
            </div>
            <h1 style={{ ...TYPE.emptyTitleMobile, margin: 0, color: T.surface, ...WRAP }}>
              Permitir que o {name} {wantsWrite ? "acesse" : "leia"} seu <span style={{ ...S, ...LIGHT, color: T.darkPurple }}>Fincla</span>?
            </h1>
            <p style={{ ...TYPE.rowText, margin: 0, color: T.darkMuted }}>{wantsWrite ? "Ele lê seus números para responder perguntas. Escrever só se você liberar abaixo." : "Ele lê seus números para responder perguntas. Só lê: não cria, não edita, não apaga."}</p>
          </header>
          <div style={{ padding: `${SPACE[24]}px ${SPACE[16]}px`, display: "flex", flexDirection: "column", gap: SPACE[24] }}>
            {orgList}
            <PermissionBlock narrow wantsWrite={wantsWrite} allowWrite={allowWrite} onToggleWrite={setAllowWrite} disabled={submitting} portfolioOn={canPortfolio && portfolio} />
            <div style={{ ...TYPE.support, display: "flex", flexDirection: "column", gap: SPACE[8], color: T.inkLight }}>
              <div>Senha, cartão de pagamento e assinatura nunca são compartilhados.</div>
              <div>Desligue quando quiser em Meu Perfil → Integrações.</div>
            </div>
            {termsRow}
            {account}
          </div>
        </div>
        <div style={{ borderTop: `1px solid ${T.border}`, padding: `${SPACE[12]}px ${SPACE[16]}px ${SAFE_BOTTOM}`, display: "flex", flexWrap: "wrap", gap: SPACE[10] }}>
          {hint}
          {actions}
        </div>
      </div>
    );
  }

  return (
    <div style={{ ...G, height: "100%", display: "flex", background: T.surface, color: T.ink }}>
      <ExplainerPanel name={name} wantsWrite={wantsWrite} />
      <main className="fincla-scroll" style={{ flex: "999 1 520px", minWidth: 0, overflowY: "auto", boxSizing: "border-box", padding: `${PAD_Y}px ${PAD_X}px`, display: "flex", flexDirection: "column", gap: GAP_BLOCK, maxWidth: FORM_MAX }}>
        <div style={{ display: "flex", justifyContent: "flex-end" }}>{account}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>
          <AppChip name={name} domain={domain} />
          <h1 style={{ ...TYPE.screenTitle, margin: 0, ...HEAVY, ...TITLE_TIGHT, ...WRAP }}>Permitir que o {name} {wantsWrite ? "acesse" : "leia"} seu Fincla?</h1>
        </div>
        {orgList}
        <PermissionBlock wantsWrite={wantsWrite} allowWrite={allowWrite} onToggleWrite={setAllowWrite} disabled={submitting} portfolioOn={canPortfolio && portfolio} />
        {termsRow}
        <div style={{ display: "flex", gap: SPACE[10], flexWrap: "wrap", justifyContent: "flex-end" }}>
          {hint}
          {actions}
        </div>
      </main>
    </div>
  );
}
