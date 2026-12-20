import React from "react";

import { listInstitutionSuggestions } from "../../../../api/portfolio";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { PILL_PAD, RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { useKeyedResource } from "../../cards/model/hooks/requestKey.js";
import { Field, OptionList, TextField } from "../../debts/create/fields.jsx";
import { useClientView } from "../../clientView/clientViewContext.js";
import { portfolioRequestKey } from "../model/portfolioFormat.js";
import { usePortfolioSummary } from "../model/usePortfolioSummary.js";
import { OTHER_INSTITUTION, PLACE_KINDS, suggestionOptions } from "./createModel.js";

export const NONE_INSTITUTION_KEY = "none";

/** E4 + instituições declaradas do E1 (sem repetir conta: o E4 manda). A declarada carrega `hint: "declared"`. */
function joinInstitutions(suggestions, institutions) {
  const base = suggestions ?? [];
  const seen = new Set(base.filter((s) => s.account_id).map((s) => s.account_id));
  const declared = (institutions ?? [])
    .filter((i) => i.account_id && !seen.has(i.account_id))
    .map((i) => ({ source: "declared", account_id: i.account_id, name: i.name, kind_hint: i.kind ?? null, hint: "declared" }));
  return [...base, ...declared];
}

/** Selo “hoje” de dentro do campo de data (CR12): só quando a data é o dia da organização (R-CR6). */
export function TodayTag() {
  return <span data-today-tag style={{ ...TYPE.stateTag, padding: PILL_PAD, borderRadius: RADIUS.pill, background: T.grayLight, color: T.inkMid, pointerEvents: "none" }}>hoje</span>;
}

/** Campo de data com o selo “hoje” dentro (CR12), à esquerda do ícone do calendário. */
export function DateWithTag({ showTag, children }) {
  return (
    <div style={{ position: "relative" }}>
      {children}
      {showTag ? <span style={{ position: "absolute", top: "50%", right: SPACE[28] + SPACE[12], transform: "translateY(-50%)" }}><TodayTag /></span> : null}
    </div>
  );
}

/** Opções de escolha única em grade (tipo de lugar 2×2, liquidez, tipos): o mesmo desenho de `OptionList`, em colunas. */
export function OptionGrid({ options, value, onChange, ariaLabel, columns = 2, disabled = false, dataSpec, compact = false }) {
  const dot = compact ? SPACE[16] : SPACE[20];
  return (
    <div role="radiogroup" aria-label={ariaLabel} data-spec={dataSpec} style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(${compact ? "min-content" : "0"}, 1fr))`, gap: SPACE[8] }}>
      {options.map((o) => {
        const selected = value === o.key;
        return (
          <button key={String(o.key)} type="button" role="radio" aria-checked={selected} disabled={disabled} onClick={() => onChange(o.key)}
            style={{
              display: "flex", alignItems: "center", gap: compact ? SPACE[6] : SPACE[10], boxSizing: "border-box", minHeight: TOUCH_TARGET, textAlign: "left", minWidth: 0,
              padding: compact ? `${SPACE[10]}px ${SPACE[8]}px` : `${SPACE[10]}px ${SPACE[12]}px`, borderRadius: RADIUS.option, background: T.surface, color: T.ink, cursor: disabled ? "not-allowed" : "pointer",
              border: selected ? `2px solid ${T.ink}` : `1px solid ${T.border}`,
            }}>
            <span aria-hidden="true" data-radio-indicator={selected ? "checked" : "unchecked"}
              style={{ flex: "none", width: dot, height: dot, boxSizing: "border-box", borderRadius: RADIUS.pill, background: T.surface, border: selected ? `${compact ? SPACE[4] : SPACE[6]}px solid ${T.ink}` : `${SPACE[2]}px solid ${T.inkGhost}` }} />
            <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
              <span style={{ ...TYPE.rowName, color: T.ink, overflowWrap: "break-word" }}>{o.label}</span>
              {o.hint ? <span style={{ ...TYPE.support, color: T.inkGhost, overflowWrap: "break-word" }}>{o.hint}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * “Onde está o dinheiro?” (CR5–CR8, R-CR1..R-CR3): nome da instituição, sugestões do Fincla (E4) filtradas pelo texto e o
 * tipo de lugar. `existingOnly` (passo da instituição do cadastro completo, Q-B5-1): só contas que já existem e a opção
 * “Sem instituição”, sem tipo de lugar (E6 não cria conta). `state` = `{ name, selectedKey, placeKind }`.
 */
export function InstitutionStep({ organizationId, isMobile = false, state, onChange, errors = {}, existingOnly = false, onSuggestions = null, onSettled = null }) {
  const clientView = useClientView();
  const suggestions = useKeyedResource({
    key: portfolioRequestKey("institution-suggestions", organizationId),
    load: () => listInstitutionSuggestions(organizationId),
  });
  // F43: o E4 não traz instituição já declarada (R-C6); o picker junta com as do E1 (`institutions[]`). Se o E1 falhar, fica só o E4.
  const portfolio = usePortfolioSummary({ organizationId });
  const joined = React.useMemo(() => joinInstitutions(suggestions.data, portfolio.data?.institutions), [suggestions.data, portfolio.data]);
  const known = joined.filter((s) => !existingOnly || s.account_id);
  const onSuggestionsRef = React.useRef(onSuggestions);
  onSuggestionsRef.current = onSuggestions;
  const portfolioSettled = portfolio.status === "ready" || portfolio.status === "error";
  // A lista junta vai ao pai a cada mudança (inclusive com o E4 fora: a declarada do E1 ainda se resolve).
  React.useEffect(() => { onSuggestionsRef.current?.(joined); }, [joined]);
  const e4Settled = suggestions.status === "ready" || suggestions.status === "error";
  const onSettledRef = React.useRef(onSettled);
  onSettledRef.current = onSettled;
  React.useEffect(() => { onSettledRef.current?.(e4Settled && portfolioSettled); }, [e4Settled, portfolioSettled]);
  const options = suggestionOptions(known, state.name, clientView.isClientView ? clientView.clientFirstName || null : null);
  const tail = existingOnly ? { key: NONE_INSTITUTION_KEY, label: "Sem instituição", hint: "o investimento fica sem conta" } : OTHER_INSTITUTION;
  const list = [...options, tail];
  const loading = suggestions.status === "loading" || suggestions.status === "idle" || !portfolioSettled;

  const choose = (key) => {
    const picked = options.find((o) => o.key === key);
    if (!picked) { onChange({ selectedKey: key, ...(key === NONE_INSTITUTION_KEY ? { name: "" } : null) }); return; }
    const s = picked.suggestion;
    onChange({ selectedKey: key, name: picked.label, ...(s.account_id && s.kind_hint ? { placeKind: s.kind_hint } : null) });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[14] }}>
      <Field label={isMobile ? "Instituição" : "Onde está o dinheiro?"} htmlFor="invest-institution" error={errors.name}>
        <TextField id="invest-institution" autoFocus isMobile={isMobile} value={state.name} invalid={Boolean(errors.name)}
          onChange={(v) => onChange({ name: v, selectedKey: null })} />
      </Field>
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
        <span style={{ ...TYPE.kpiLabelMobile, color: T.inkLight }}>Sugestões</span>
        {loading ? (
          <div data-testid="suggestions-loading" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
            <SkelBlock width="100%" height={TOUCH_TARGET} />
            <SkelBlock width="100%" height={TOUCH_TARGET} />
          </div>
        ) : (
          <>
            {suggestions.status === "error" ? (
              <span role="alert" style={{ ...TYPE.support, color: T.inkMid }}>
                Não foi possível carregar as sugestões.{" "}
                <button type="button" onClick={suggestions.retry} style={{ ...TYPE.link, color: T.blue, background: "none", border: 0, padding: 0, cursor: "pointer" }}>Tentar de novo</button>
              </span>
            ) : null}
            <OptionList ariaLabel="Sugestões de instituição" value={state.selectedKey} onChange={choose} options={list.map((o) => ({ key: o.key, label: o.label, hint: o.hint }))} />
          </>
        )}
      </div>
      {existingOnly ? null : (
        <Field label="Que tipo de lugar é?">
          <OptionGrid ariaLabel="Tipo de lugar" value={state.placeKind} onChange={(placeKind) => onChange({ placeKind })} options={PLACE_KINDS} />
        </Field>
      )}
    </div>
  );
}
