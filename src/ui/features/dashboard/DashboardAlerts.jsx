import React from "react";
import { T } from "../../tokens";
import { G } from "../../typography";

/** Seção "avisos" da tela: o aviso de falha da API. Os avisos de hoje moram no card principal (`AlertsBlock`). */
export function DashboardAlerts({ vm }) {
  const { apiError, refetch, anim } = vm;
  return (
    apiError ? (
        <div style={{ ...anim(0.01), position: "relative", zIndex: 1, background: T.amberLight, border: `1px solid ${T.amber}33`, borderRadius: 12, padding: "12px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ ...G, fontSize: 12, color: T.inkMid, flex: "1 1 220px" }}>
            Não foi possível carregar o dashboard agora. Os valores abaixo podem estar incompletos até a próxima tentativa.
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => refetch()}
              style={{
                ...G,
                background: T.ink,
                color: "#fff",
                border: "none",
                borderRadius: 9,
                padding: "8px 14px",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Tentar novamente
            </button>
            <span style={{ ...G, fontSize: 11, fontWeight: 700, color: T.amber, maxWidth: "100%", wordBreak: "break-word" }}>
              API: {apiError}
            </span>
          </div>
        </div>
      ) : null
  );
}
