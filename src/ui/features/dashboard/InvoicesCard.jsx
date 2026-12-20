import React, { useState } from "react";
import { SkelBlock, SkelPhase, SkelText } from "../../components/Skeleton.jsx";
import { RADIUS, SPACE, T, TOUCH_TARGET } from "../../tokens";
import { TYPE } from "../../typography";
import { G, MONEY } from "../../typography";
import { canMarkPaid, describeEntry, invoiceNavOpts, invoicesCardState, money, totalText } from "./invoicesView.js";
import { readShape } from "./dashboardShape.js";
import { useSectionHeight } from "./useSectionHeight.jsx";
import { useSkeletonGate } from "./useSkeletonGate.js";

const CHIP_TONES = {
  neutral: { bg: T.grayLight, fg: T.inkMid },
  amber: { bg: T.amberLight, fg: "#92400E" },
  red: { bg: T.redLight, fg: T.redDeep },
  green: { bg: T.greenLight, fg: T.greenDeep },
};
const DESKTOP_MAX = 3;
const CARDS_NAV = { path: "/cards" };
// "+ Adicionar cartão" leva a /cards?new=card: o Hub de Cartões abre o diálogo de novo cartão.
const NEW_CARD_NAV = { path: "/cards", newCard: true };
const TONES = {
  blue: { bg: T.blueLight, fg: T.blue },
  green: { bg: T.greenLight, fg: T.greenDeep },
  red: { bg: T.redLight, fg: T.redDeep },
};
const ICONS = {
  card: <><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><line x1="2.5" y1="10" x2="21.5" y2="10" /><line x1="6" y1="15" x2="10" y2="15" /></>,
  check: <polyline points="5 12.5 10 17 19 7.5" />,
  alert: <><circle cx="12" cy="12" r="9" /><line x1="12" y1="7.5" x2="12" y2="13" /><line x1="12" y1="16.5" x2="12" y2="16.6" /></>,
};
const BTN = { ...G, ...TYPE.link, padding: `0 ${SPACE[16]}px`, borderRadius: RADIUS.control, cursor: "pointer" };

/** Estado do card (prancha FaturasEstadosA): ícone em quadrado 44 (40 no celular), título 14/600, frase 13 e UMA ação. */
function StateBlock({ tone, icon, title, text, mobile, children, testId, alert = false }) {
  const t = TONES[tone];
  const box = mobile ? 40 : 44;
  return (
    <div data-testid={testId} style={{ display: "flex", flexDirection: "column", gap: mobile ? SPACE[12] : SPACE[16] }}>
      <div role={alert ? "alert" : undefined} style={{ display: "flex", gap: mobile ? SPACE[12] : SPACE[14], alignItems: "flex-start" }}>
        <span style={{ flex: "none", width: box, height: box, borderRadius: RADIUS.chip, background: t.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg aria-hidden="true" width={mobile ? 20 : 22} height={mobile ? 20 : 22} viewBox="0 0 24 24" fill="none" stroke={t.fg} strokeWidth={icon === "card" ? 1.8 : icon === "check" ? 2 : 1.9} strokeLinecap="round" strokeLinejoin="round">{ICONS[icon]}</svg>
        </span>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4], minWidth: 0 }}>
          <span style={{ ...G, ...TYPE.rowName, color: T.ink }}>{title}</span>
          {text ? <span style={{ ...G, ...TYPE.support, color: T.inkLight }}>{text}</span> : null}
        </div>
      </div>
      {children}
    </div>
  );
}

/**
 * Skeleton text keeps the MEASURES of the invite copy but never its words: the placeholder is invisible, yet it is in
 * the DOM, and a skeleton that reads "Você ainda não cadastrou cartão" says "no card" while the cards are still loading.
 */
const neutralSample = (copy) => copy.replace(/\S/g, "x");

const buttonHeight = (mobile) => (mobile ? TOUCH_TARGET : 40);

/** Org sem nenhum cartão: o convite. O botão fica sozinho, à esquerda (não há outra ação). */
export function InvoicesNoCardEmpty({ mobile, onNav }) {
  return (
    <StateBlock
      testId="invoices-no-card" tone="blue" icon="card" mobile={mobile}
      title={mobile ? "Nenhum cartão cadastrado" : "Você ainda não cadastrou cartão de crédito"}
      text={mobile ? "Veja faturas, vencimentos e limite aqui." : "Cadastre e veja aqui quanto vem em cada fatura, quando vence e quanto do limite já usou. Avisamos antes do vencimento."}
    >
      <div style={{ display: "flex", justifyContent: "flex-start" }}>
        <button type="button" onClick={() => onNav("cards", NEW_CARD_NAV)} style={{ ...BTN, height: buttonHeight(mobile), border: 0, background: T.ink, color: T.surface }}>+ Adicionar cartão</button>
      </div>
    </StateBlock>
  );
}

function ViewCardsLink({ mobile, onNav }) {
  return (
    <button type="button" onClick={() => onNav("cards", CARDS_NAV)} style={{ ...G, ...TYPE.link, alignSelf: "flex-start", background: "none", border: 0, padding: 0, color: T.blue, cursor: "pointer", ...(mobile ? { minHeight: TOUCH_TARGET } : {}) }}>Ver cartões →</button>
  );
}

const cardsLabel = (n) => (n === 1 ? "cartão" : "cartões");

/** Banda do cartão que não carregou: o que veio fica na tela e o total pode estar incompleto. */
function PartialBand({ mobile, failedCards, onRetry }) {
  return (
    <div data-testid="invoices-partial" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], padding: `${SPACE[10]}px ${SPACE[12]}px`, borderRadius: RADIUS.control, background: T.surfaceHov, ...TYPE.support, color: T.inkMid }}>
      <span style={G}>{failedCards === 1 ? "1 cartão não carregou." : `${failedCards} cartões não carregaram.`} O total pode estar incompleto.</span>
      <button type="button" onClick={onRetry} style={{ ...G, ...TYPE.link, flex: "none", height: mobile ? TOUCH_TARGET : TOUCH_TARGET - SPACE[12], padding: `0 ${SPACE[4]}px`, border: 0, background: "transparent", color: T.blue, cursor: "pointer" }}>Tentar de novo</button>
    </div>
  );
}

/** Chip tracejado do cartão que não pôde ser lido (não é uma aba: não há fatura para escolher). */
function FailedChip({ item, mobile }) {
  return (
    <div data-testid="invoices-failed-chip" style={{ ...G, flex: mobile ? "none" : undefined, display: "flex", flexDirection: "column", justifyContent: mobile ? "center" : undefined, gap: mobile ? 1 : SPACE[4], minHeight: mobile ? 48 : 52, padding: mobile ? "6px 14px" : "9px 11px", boxSizing: "border-box", border: `1px dashed ${T.borderHov}`, borderRadius: RADIUS.chip, background: T.surface, minWidth: 0 }}>
      <span style={{ display: "flex", alignItems: "center", gap: SPACE[6], ...TYPE.chipLabel, color: T.inkMid, whiteSpace: "nowrap" }}>
        <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: item.color, flexShrink: 0 }} />
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{item.name}</span>
      </span>
      <span style={{ ...TYPE.support, color: T.inkGhost }}>não carregou</span>
    </div>
  );
}

function Tab({ entry, selected, onPick, mobile }) {
  // Computador: as medidas da prancha de tela inteira (ESCALA E18): 52 de altura, rótulo 11 e valor 13; o selecionado troca 1 px de padding por 1 de borda.
  const pad = mobile ? (selected ? "5px 13px" : "6px 14px") : selected ? "7px 9px" : "8px 10px";
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onPick}
      style={{
        ...G, flex: mobile ? "none" : undefined, display: "flex", flexDirection: "column", alignItems: "flex-start",
        justifyContent: mobile ? "center" : undefined, gap: mobile ? 1 : SPACE[2], minHeight: mobile ? 48 : 52, padding: pad,
        border: selected ? `2px solid ${T.ink}` : `1px solid ${T.border}`, borderRadius: 12,
        background: selected ? T.bg : T.surface, color: T.ink, cursor: "pointer", textAlign: "left",
        whiteSpace: mobile ? "nowrap" : undefined, minWidth: 0,
      }}
    >
      {/* tokens-ok: rótulo do chip no computador, medida da prancha de tela inteira (ESCALA E18: 11, ícone a 5) */}
      <span style={{ display: "flex", alignItems: "center", gap: mobile ? 6 : 5, fontSize: mobile ? 12 : 11, fontWeight: selected || !mobile ? 600 : 500, color: selected ? T.ink : T.inkMid, maxWidth: "100%" }}>
        <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: entry.color, flexShrink: 0 }} />
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{entry.name}</span>
      </span>
      <span style={{ ...MONEY, ...(mobile ? { fontSize: 14, fontWeight: 600, lineHeight: 1.2 } : { fontSize: TYPE.chipValue.fontSize, fontWeight: TYPE.chipValue.fontWeight }), whiteSpace: "nowrap" }}>{money(entry.amount, entry.currency)}</span>
    </button>
  );
}

/**
 * O que se vê de UMA fatura: status, vencimento, % do limite e limite livre, e as ações. Usado pelo card
 * e pelo detalhe do aviso "Fatura do X vence…" na gaveta. `showAmount` põe o valor em destaque (a gaveta
 * não tem as abas do card); `bare` tira a linha e o respiro de cima.
 */
export function InvoiceDetail({ entry, today, mobile = false, invoices, onNav, showAmount = false, bare = false }) {
  const { chip, status, dueLabel } = describeEntry(entry, today);
  const tone = CHIP_TONES[chip.tone];
  const paid = entry.status === "paid";
  const busy = invoices.busyId === entry.cardId;
  const pct = Number.isFinite(entry.usagePercent) ? Math.max(0, Math.min(100, entry.usagePercent)) : null;
  const limitText = !entry.hasLimit
    ? "Limite não cadastrado"
    : pct == null
      ? "— do limite"
      : `${Math.round(entry.usagePercent)}% do limite${mobile ? "" : ` · ${money(entry.availableLimit, entry.currency)} livres`}`;
  const chipEl = (
    <span style={{ ...G, padding: "3px 8px", borderRadius: 999, background: tone.bg, color: tone.fg, fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>{chip.text}</span>
  );
  // A trilha existe mesmo sem limite (sem preenchimento): o card não muda de altura ao trocar de cartão.
  const bar = (
    <div style={{ height: 6, borderRadius: 999, background: T.grayLight }}>
      {pct == null ? null : <div style={{ width: `${pct}%`, height: 6, borderRadius: 999, background: entry.color }} />}
    </div>
  );
  const action = paid ? (
    <button type="button" disabled={busy} onClick={async () => { if (await invoices.undoPaid(entry)) invoices.onPaidChanged?.(); }} style={{ ...G, height: 40, padding: "0 14px", borderRadius: 10, border: `1px solid ${T.border}`, background: T.surface, color: T.ink, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
      Desfazer pagamento
    </button>
  ) : canMarkPaid(entry) ? (
    <button
      type="button" disabled={busy}
      onClick={async () => { if (await invoices.markPaid(entry)) invoices.onPaidChanged?.(); }}
      style={{ ...G, height: 40, padding: "0 14px", border: 0, borderRadius: 10, background: T.ink, color: "#fff", fontSize: 13, fontWeight: 600, cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1 }}
    >
      Marcar como paga
    </button>
  ) : null;
  const link = (
    <button type="button" onClick={() => onNav("cards", invoiceNavOpts(entry))} style={{ ...G, background: "none", border: 0, padding: 0, fontSize: 13, fontWeight: 600, color: T.blue, cursor: "pointer" }}>
      Ver fatura
    </button>
  );
  const error = invoices.actionError ? (
    <div role="alert" style={{ ...G, fontSize: 12, color: T.red }}>{invoices.actionError}</div>
  ) : null;

  if (mobile) {
    return (
      <div data-testid="invoice-detail" style={{ display: "flex", flexDirection: "column", gap: 10, padding: "0 16px" }}>
        <div style={{ ...G, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 13, color: T.inkLight }}>
          <span>{status} · {dueLabel}</span>{chipEl}
        </div>
        {bar}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, minHeight: 40 }}>
          <span style={{ ...G, fontSize: 12, color: T.inkGhost }}>{limitText}</span>
          <span style={{ display: "flex", gap: SPACE[12], alignItems: "center" }}>{action}{link}</span>
        </div>
        {error}
      </div>
    );
  }
  return (
    <div data-testid="invoice-detail" style={{ display: "flex", flexDirection: "column", gap: 12, ...(bare ? {} : { paddingTop: 14, borderTop: `1px solid ${T.grayLight}` }) }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <span style={{ ...G, fontSize: 14, fontWeight: 600 }}>{entry.name}</span>{chipEl}
      </div>
      {showAmount ? <div data-testid="invoice-amount" style={{ ...MONEY, fontSize: 20, fontWeight: 700, color: T.ink }}>{money(entry.amount, entry.currency)}</div> : null}
      <div style={{ ...G, display: "flex", justifyContent: "space-between", fontSize: 13, color: T.inkLight }}>
        <span>{status}</span><span>{dueLabel}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {bar}
        <div style={{ ...G, fontSize: 12, color: T.inkGhost }}>{limitText}</div>
      </div>
      <div style={{ display: "flex", gap: 12, alignItems: "center", minHeight: 40 }}>{action}{link}</div>
      {error}
    </div>
  );
}

/** Título do card (igual em todos os estados): o mesmo texto, tamanho e lugar com ou sem faturas. */
function CardTitle({ mobile, side, id, right = null }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", ...side, gap: SPACE[8] }}>
      <h2 id={id} style={{ ...G, margin: 0, ...(mobile ? TYPE.cardTitleMobile : TYPE.cardTitle), color: T.ink }}>Faturas dos cartões</h2>
      {right}
    </div>
  );
}

/**
 * Card "Faturas dos cartões" (#374), autocontido: lê `vm.invoices` (montado a partir de `invoices_due` do `/v1/overview`),
 * `vm.isMobile`, `vm.onNav`, `vm.todayYmd`. Está SEMPRE na tela (com organização): carregando, com faturas,
 * sem cartão, sem fatura a pagar, com erro ou com falha parcial (`invoicesCardState`).
 * Marcar como paga mexe no saldo das contas: `vm.onInvoicePaidChanged` recarrega o resto da tela.
 */
export function InvoicesCard({ vm }) {
  const { invoices, isMobile, onNav, todayYmd, onInvoicePaidChanged } = vm;
  const [selectedId, setSelectedId] = useState(null);
  const entries = invoices?.entries ?? [];
  // Sessão ainda carregando: o card já está no lugar, em esqueleto.
  const kind = invoicesCardState({
    status: invoices?.status === "idle" && vm.sessionPending ? "loading" : invoices?.status ?? "idle",
    entries, cardCount: invoices?.cardCount, failedCards: invoices?.failedCards ?? 0,
  });
  // Carregando: esqueleto com a moldura e o título do card. Com faturas na última visita, as medidas do conteúdo
  // (abas e detalhe); sem formato guardado (1ª visita) ou sem faturas, as do estado vazio. A altura vem da guardada.
  const expectsInvoices = readShape(vm.shapeOrgId ?? vm.organizationId).invoiceRows > 0;
  const loading = kind === "loading";
  const phase = useSkeletonGate(loading, "invoices");
  const skeleton = loading || phase === "blank" || phase === "skeleton";
  const { sentinel, minHeight } = useSectionHeight(vm.shapeOrgId ?? vm.organizationId, `invoices${isMobile ? "-m" : ""}`, { skeleton, hidden: phase === "blank", morph: false });
  const frame = { background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, display: "flex", flexDirection: "column", gap: isMobile ? 12 : 16, padding: isMobile ? "14px 0 16px" : "20px 22px", minWidth: 0 };
  const side = { padding: isMobile ? "0 16px" : 0 };
  if (skeleton) {
    return (
      <SkelPhase.Provider value={phase}>
        <section aria-busy="true" data-testid="invoices-card-skeleton" style={{ ...frame, minHeight }}>
          {sentinel}
          <CardTitle mobile={isMobile} side={side} right={expectsInvoices ? <span style={{ ...MONEY, fontSize: isMobile ? 12 : 13 }}><SkelText sample="0.000,00 no total" /></span> : null} />
          {expectsInvoices ? (
            <>
              <div style={side}><SkelBlock height={isMobile ? 48 : 52} radius={12} /></div>
              <div style={side}><SkelBlock height={isMobile ? 120 : 140} radius={12} /></div>
            </>
          ) : (
            // 1ª visita (ou sem faturas na última): as medidas do convite (ícone, duas linhas e o botão).
            <div style={{ ...side, display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[16] }}>
              <div style={{ display: "flex", gap: isMobile ? SPACE[12] : SPACE[14], alignItems: "flex-start" }}>
                <SkelBlock width={isMobile ? 40 : 44} height={isMobile ? 40 : 44} radius={12} style={{ flex: "none" }} />
                <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4] }}>
                  <SkelText sample={neutralSample("Você ainda não cadastrou cartão de crédito")} />
                  <SkelText sample={neutralSample(isMobile ? "Veja faturas, vencimentos e limite aqui." : "Cadastre e veja aqui quanto vem em cada fatura, quando vence")} />
                </div>
              </div>
              <SkelBlock width={150} height={isMobile ? 44 : 40} radius={10} />
            </div>
          )}
        </section>
      </SkelPhase.Provider>
    );
  }
  if (kind === "hidden") return null;

  const stateCard = (body, { linkRow = false } = {}) => (
    <section aria-labelledby="invoices-card-title" data-testid="invoices-card" className={phase === "enter" ? "fincla-data-in" : undefined} style={{ ...frame, ...(isMobile && linkRow ? { paddingBottom: SPACE[6] } : {}) }}>
      {sentinel}
      <CardTitle mobile={isMobile} side={side} id="invoices-card-title" />
      <div style={side}>{body}</div>
    </section>
  );
  const retry = () => invoices.retry?.();
  if (kind === "no-card") return stateCard(<InvoicesNoCardEmpty mobile={isMobile} onNav={onNav} />);
  if (kind === "error") {
    return stateCard(
      <StateBlock testId="invoices-error" alert tone="red" icon="alert" mobile={isMobile} title="Não deu para carregar as faturas" text={isMobile ? "Seus dados estão salvos." : "Seus dados estão salvos. Tente de novo em instantes."}>
        <div>
          <button type="button" onClick={retry} style={{ ...BTN, height: buttonHeight(isMobile), border: `1px solid ${T.borderHov}`, background: T.surface, color: T.ink }}>Tentar de novo</button>
        </div>
      </StateBlock>,
    );
  }
  if (entries.length === 0) {
    // "none-due" (todos os cartões lidos) ou "partial" sem nenhuma fatura entre os que vieram (a banda diz o que faltou).
    const n = invoices?.cardCount ?? 0;
    const text = kind === "partial" ? null : `${n === 1 ? "Seu cartão está" : `Seus ${n} cartões estão`} em dia.${isMobile ? "" : " Quando houver compra, a fatura aparece aqui."}`;
    return stateCard(
      <StateBlock testId="invoices-none-due" tone="green" icon="check" mobile={isMobile} title="Nenhuma fatura a pagar agora" text={text}>
        {kind === "partial" ? <PartialBand mobile={isMobile} failedCards={invoices.failedCards} onRetry={retry} /> : <ViewCardsLink mobile={isMobile} onNav={onNav} />}
      </StateBlock>,
      { linkRow: kind !== "partial" },
    );
  }

  const selected = entries.find((e) => e.cardId === selectedId) ?? entries[0];
  const today = todayYmd ?? "";
  const total = totalText(entries);
  const failedItems = kind === "partial" ? (invoices.failed ?? []) : [];
  const visible = isMobile ? entries : entries.slice(0, Math.max(0, DESKTOP_MAX - failedItems.length) || DESKTOP_MAX);
  const shownFailed = isMobile ? failedItems : failedItems.slice(0, DESKTOP_MAX - visible.length);
  const hidden = isMobile ? 0 : entries.length + failedItems.length - visible.length - shownFailed.length;
  const onPaidChanged = onInvoicePaidChanged ?? (() => { vm.refetch?.(); vm.reloadAccounts?.(); });
  const inv = { ...invoices, onPaidChanged };
  const pick = (e) => () => setSelectedId(e.cardId);

  return (
    <section
      aria-labelledby="invoices-card-title"
      data-testid="invoices-card"
      className={phase === "enter" ? "fincla-data-in" : undefined}
      style={frame}
    >
      {sentinel}
      <CardTitle mobile={isMobile} side={side} id="invoices-card-title" right={<span style={{ ...MONEY, fontSize: isMobile ? 12 : 13, color: T.inkLight }}>{isMobile ? total : `${total} no total`}</span>} />
      {isMobile ? (
        <div role="tablist" aria-label="Cartões" className="invoices-chips" style={{ display: "flex", gap: 8, overflowX: "auto", padding: "0 16px", scrollbarWidth: "none" }}>
          {visible.map((e) => <Tab key={e.cardId} entry={e} mobile selected={e.cardId === selected.cardId} onPick={pick(e)} />)}
          {shownFailed.map((f) => <FailedChip key={f.cardId} item={f} mobile />)}
        </div>
      ) : (
        <div role="tablist" aria-label="Cartões" style={{ display: "grid", gridTemplateColumns: `repeat(${DESKTOP_MAX}, minmax(0, 1fr))${hidden ? " 44px" : ""}`, gap: 6 }}>
          {visible.map((e) => <Tab key={e.cardId} entry={e} selected={e.cardId === selected.cardId} onPick={pick(e)} />)}
          {shownFailed.map((f) => <FailedChip key={f.cardId} item={f} />)}
          {hidden > 0 ? (
            <a
              href="/cards" role="link" aria-label="Ver os outros cartões"
              onClick={(ev) => { ev.preventDefault(); onNav("cards"); }}
              style={{ ...G, display: "flex", alignItems: "center", justifyContent: "center", minHeight: 52, border: `1px dashed ${T.borderHov}`, borderRadius: 12, fontSize: 13, fontWeight: 600, color: T.inkMid, textDecoration: "none" }}
            >
              +{hidden}
            </a>
          ) : null}
        </div>
      )}
      <InvoiceDetail entry={selected} today={today} mobile={isMobile} invoices={inv} onNav={onNav} />
      {kind === "partial" ? <div style={side}><PartialBand mobile={isMobile} failedCards={invoices.failedCards} onRetry={retry} /></div> : null}
    </section>
  );
}
