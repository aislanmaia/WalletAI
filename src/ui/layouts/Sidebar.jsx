import React from "react";
import {
  LayoutDashboard,
  ArrowLeftRight,
  Wallet,
  CreditCard,
  Landmark,
  TrendingUp,
  Compass,
  Activity,
  Repeat,
  FileText,
  Settings,
  LogOut,
} from "lucide-react";
import { T } from "../tokens";
import { G } from "../typography";
import { SAFE_LEFT } from "./safeArea.js";
import { SIDEBAR_BASE_WIDTH } from "./mainScroll.js";
import { useClientView } from "../features/clientView/clientViewContext.js";
import { AccountAreaSwitcher } from "../features/consultant/AccountAreaSwitcher.jsx";
import {
  getDisplayName,
  getInitials,
  getPlanBadge,
} from "../features/auth/userDisplay.js";

export const SIDEBAR_NAV = [
  { sec: "PRINCIPAL" },
  { id: "dashboard", label: "Visão Geral", Icon: LayoutDashboard },
  { id: "transactions", label: "Transações", Icon: ArrowLeftRight },
  { id: "recurring", label: "Recorrências", Icon: Repeat },
  { id: "rhythm", label: "Ritmo de Gastos", Icon: Activity },
  { id: "planning", label: "Planejamento", Icon: Compass },
  { sec: "GESTÃO" },
  { id: "accounts", label: "Minhas Contas", Icon: Wallet },
  { id: "cards", label: "Cartões", Icon: CreditCard },
  { id: "debts", label: "Dívidas", Icon: Landmark },
  { id: "investments", label: "Investimentos", Icon: TrendingUp },
  { id: "reports", label: "Relatórios", Icon: FileText },
  { sec: "CONFIGURAÇÕES" },
  { id: "profile", label: "Perfil", Icon: Settings },
];

/** O que o menu mostra: na visão do cliente o Perfil (e a seção dele) não existe. */
export function navFor(isClientView) {
  return isClientView ? SIDEBAR_NAV.filter((item) => item.id !== "profile" && item.sec !== "CONFIGURAÇÕES") : SIDEBAR_NAV;
}

function SidebarInner({ page, onNav, user, hasPersonalArea }) {
  const { isClientView } = useClientView();
  // O rodapé é sempre de quem está logado (o consultor); na visão do cliente não leva ao Perfil.
  const footerGradient = isClientView ? `linear-gradient(135deg,${T.ink},${T.purple})` : `linear-gradient(135deg,${T.blue},${T.purple})`;
  return (
    <div
      style={{
        // Aparelho deitado: o fundo branco sangra até a borda e a logo e os itens recuam do entalhe.
        width: `calc(${SIDEBAR_BASE_WIDTH}px + ${SAFE_LEFT})`,
        minWidth: `calc(${SIDEBAR_BASE_WIDTH}px + ${SAFE_LEFT})`,
        paddingLeft: SAFE_LEFT,
        boxSizing: "border-box",
        background: T.surface,
        borderRight: `1px solid ${T.border}`,
        display: "flex",
        flexDirection: "column",
        // Altura vem do pai (shell em `100dvh` no desktop, drawer `inset:0` no
        // mobile). `100vh` ignorava a barra do browser mobile e estourava.
        height: "100%",
      }}
    >
      <div
        style={{
          height: 64,
          boxSizing: "border-box",
          flexShrink: 0,
          padding: "0 20px",
          borderBottom: `1px solid ${T.border}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <img
            src="/logo.png"
            alt="Fincla"
            width={24}
            height={24}
            style={{ objectFit: "contain", display: "block", flexShrink: 0 }}
          />
          <span style={{ ...G, fontSize: 14, fontWeight: 700, color: T.ink, letterSpacing: "-0.02em" }}>Fincla</span>
        </div>
      </div>

      <nav className="fincla-scroll" style={{ flex: 1, minHeight: 0, padding: "6px 8px", overflowY: "auto" }}>
        {navFor(isClientView).map((item, i) => {
          if (item.sec) {
            return (
              <div
                key={i}
                style={{
                  ...G,
                  fontSize: 11,
                  fontWeight: 500,
                  color: T.inkGhost,
                  textTransform: "uppercase",
                  letterSpacing: "0.09em",
                  padding: "14px 6px 3px",
                  userSelect: "none",
                }}
              >
                {item.sec}
              </div>
            );
          }
          const active = page === item.id;
          const { Icon } = item;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => {
                onNav(item.id);
              }}
              onMouseEnter={(e) => {
                if (!active) e.currentTarget.style.background = T.bg;
              }}
              onMouseLeave={(e) => {
                if (!active) e.currentTarget.style.background = "transparent";
              }}
              style={{
                ...G,
                width: "100%",
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 10px",
                borderRadius: 8,
                border: "none",
                cursor: "pointer",
                marginBottom: 1,
                transition: "background 0.12s",
                background: active ? T.ink : "transparent",
                color: active ? "#fff" : T.inkMid,
                fontWeight: active ? 600 : 400,
                fontSize: 13,
              }}
            >
              <Icon size={14} strokeWidth={active ? 2.5 : 1.8} color={active ? "#fff" : T.inkLight} />
              <span style={{ flex: 1, textAlign: "left", color: active ? "#fff" : T.inkMid }}>{item.label}</span>
              {item.badge ? (
                <span
                  style={{
                    ...G,
                    fontSize: 11,
                    fontWeight: 700,
                    color: active ? "rgba(255,255,255,0.8)" : T.blue,
                    background: active ? "rgba(255,255,255,0.15)" : T.blueLight,
                    padding: "1px 6px",
                    borderRadius: 99,
                  }}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div style={{ padding: "10px 12px 14px", borderTop: `1px solid ${T.border}`, display: "flex", flexDirection: "column", gap: 8 }}>
        <AccountAreaSwitcher current="personal" user={user} hasPersonalArea={hasPersonalArea} />
        <div
          role="presentation"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 8px",
            borderRadius: 9,
            cursor: isClientView ? "default" : "pointer",
            transition: "background 0.13s",
          }}
          onMouseEnter={(e) => {
            // Na visão do cliente o rodapé não é clicável: só revela o "Sair", sem fundo de hover.
            if (!isClientView) e.currentTarget.style.background = T.bg;
            const lb = e.currentTarget.querySelector(".sb-logout");
            if (lb) lb.style.opacity = "1";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = "transparent";
            const lb = e.currentTarget.querySelector(".sb-logout");
            if (lb) lb.style.opacity = "0";
          }}
          onClick={isClientView ? undefined : () => onNav("profile")}
        >
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt=""
              width={28}
              height={28}
              style={{ borderRadius: 9999, objectFit: "cover", flexShrink: 0 }}
            />
          ) : (
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: 9999,
                background: footerGradient,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 11,
                fontWeight: 800,
                color: "#fff",
                flexShrink: 0,
              }}
            >
              {getInitials(user)}
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                ...G,
                fontSize: 12,
                fontWeight: 600,
                color: T.ink,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              title={getDisplayName(user)}
            >
              {getDisplayName(user)}
            </div>
            {isClientView ? (
              <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.purple, letterSpacing: "0.04em" }}>CONSULTOR</div>
            ) : (() => {
              const badge = getPlanBadge(user);
              if (!badge) return null;
              return (
                <span
                  data-testid="sidebar-plan-badge"
                  style={{
                    ...G,
                    fontSize: 11,
                    fontWeight: 700,
                    color: badge.color,
                    background: badge.bg,
                    padding: "1px 6px",
                    borderRadius: 99,
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                  }}
                >
                  {badge.label}
                </span>
              );
            })()}
          </div>
          <button
            type="button"
            className="sb-logout"
            onClick={(e) => {
              e.stopPropagation();
              onNav("__logout__");
            }}
            title="Sair da conta"
            style={{
              opacity: 0,
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: 5,
              borderRadius: 7,
              display: "flex",
              alignItems: "center",
              transition: "opacity 0.15s, background 0.12s",
              flexShrink: 0,
            }}
            onMouseEnter={(e) => {
              e.stopPropagation();
              e.currentTarget.style.background = T.redLight;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "none";
            }}
          >
            <LogOut size={13} color={T.red} />
          </button>
        </div>
      </div>
    </div>
  );
}

/** Barra lateral do computador. No celular a navegação é a barra de baixo (`BottomTabBar`). */
export function Sidebar({ page, onNav, user, hasPersonalArea }) {
  return <SidebarInner page={page} onNav={onNav} user={user} hasPersonalArea={hasPersonalArea} />;
}
