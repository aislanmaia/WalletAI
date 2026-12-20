import React from "react";
import { Check } from "lucide-react";

import { BottomSheet } from "../../../components/BottomSheet.jsx";
import { Btn } from "../../../components/primitives.jsx";
import { RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { TYPE } from "../../../typography";
import { SORT_OPTIONS } from "./homeModel.js";

const ACTIONS = Object.freeze({
  create: { title: "Informar um investimento", hint: "instituição e valor; o detalhe pode ficar para depois" },
  check: { title: "Conferir valores do mês", hint: "valor de hoje e “colocou ou tirou dinheiro?” de cada instituição" },
  flow: { title: "Colocou ou tirou dinheiro?", hint: "só a resposta, sem mexer no valor" },
  sort: { title: "Ordenar a lista", hint: "maior valor primeiro · nome · conferida há mais tempo" },
});

function Option({ title, hint, onSelect, first, checked = false }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], width: "100%", minHeight: 56 /* tokens-ok: altura mínima da opção da folha (prancha) */, padding: `${SPACE[10]}px 0`, background: "transparent", border: 0, borderTop: first ? 0 : `1px solid ${T.grayLight}`, textAlign: "left", cursor: "pointer", font: "inherit", color: T.ink }}
    >
      <span style={{ display: "flex", flexDirection: "column" }}>
        <span style={{ ...TYPE.cardTitleMobile, color: T.ink }}>{title}</span>
        {hint ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{hint}</span> : null}
      </span>
      {checked ? <Check size={18} aria-hidden="true" color={T.ink} /> : null}
    </button>
  );
}

/**
 * Folha do ⋯ (B1 I-M21, B2 Q-B2-5): sem título visível (Q-B1-9; o nome é `ariaLabel`), “Fechar” embaixo. No Vazio só “Informar
 * um investimento”. “Ordenar a lista” abre as 3 ordens na mesma folha (a prancha só desenha o item).
 */
export function PortfolioMobileMenu({ empty = false, sort, onSort, onCreate, onCheck, onFlow, onClose }) {
  const [view, setView] = React.useState("actions");
  const run = (fn) => () => { onClose(); fn(); };
  return (
    <BottomSheet native hideHeader ariaLabel="Ações de Investimentos" onClose={onClose} trapFocus>
      <div role="menu" aria-label="Ações de Investimentos" style={{ display: "flex", flexDirection: "column" }}>
        {view === "sort" ? (
          SORT_OPTIONS.map((option, index) => (
            <Option key={option.value} first={index === 0} title={option.label[0].toUpperCase() + option.label.slice(1)} hint={null} checked={option.value === sort} onSelect={() => { onSort(option.value); onClose(); }} />
          ))
        ) : (
          <>
            <Option first {...ACTIONS.create} onSelect={run(onCreate)} />
            {empty ? null : (
              <>
                <Option {...ACTIONS.check} onSelect={run(onCheck)} />
                <Option {...ACTIONS.flow} onSelect={run(onFlow)} />
                <Option {...ACTIONS.sort} onSelect={() => setView("sort")} />
              </>
            )}
          </>
        )}
      </div>
      <Btn variant="outGray" size="xl" full onClick={onClose} style={{ marginTop: SPACE[10], background: T.grayLight, border: 0, borderRadius: RADIUS.chip, minHeight: TOUCH_TARGET }}>Fechar</Btn>
    </BottomSheet>
  );
}
