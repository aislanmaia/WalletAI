import { useEffect, useState } from "react";

const MINUTE_MS = 60_000;

/**
 * F-F7: o instante corrente, re-renderizando a cada virada de minuto enquanto a aba está visível.
 * Aba oculta: não agenda nada; ao voltar, atualiza na hora.
 */
export function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer = null;
    const clear = () => { if (timer !== null) { clearTimeout(timer); timer = null; } };
    const tick = () => {
      const current = new Date();
      setNow(current);
      clear();
      if (document.visibilityState === "hidden") return;
      timer = setTimeout(tick, MINUTE_MS - (current.getTime() % MINUTE_MS) + 50);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") tick();
      else clear();
    };
    if (document.visibilityState !== "hidden") {
      timer = setTimeout(tick, MINUTE_MS - (Date.now() % MINUTE_MS) + 50);
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clear();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return now;
}
