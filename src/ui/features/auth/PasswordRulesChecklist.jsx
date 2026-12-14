import { Check, Circle } from "lucide-react";
import { T } from "../../tokens";
import { G } from "../../typography";
import { PASSWORD_RULES } from "./passwordRules.js";

/** Every password rule, visible before the first submit; each one turns green as it is met. */
export function PasswordRulesChecklist({ password, id }) {
  return (
    <ul id={id} aria-label="Regras da senha" style={{ listStyle:"none", margin:"10px 0 0", padding:0, display:"flex", flexDirection:"column", gap:5 }}>
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password ?? "");
        return (
          <li key={rule.id} data-met={met ? "true" : "false"}
            style={{ ...G, fontSize:12, lineHeight:1.4, color: met ? T.green : T.inkMid, display:"flex", alignItems:"center", gap:7 }}>
            {met ? <Check size={13} strokeWidth={2.6} aria-hidden /> : <Circle size={11} aria-hidden style={{ margin:"0 1px" }} />}
            <span>{rule.label}</span>
            <span style={{ position:"absolute", width:1, height:1, overflow:"hidden", clip:"rect(0 0 0 0)" }}>{met ? " (cumprida)" : " (falta)"}</span>
          </li>
        );
      })}
    </ul>
  );
}
