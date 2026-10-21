"use client";

import { useEffect, useMemo, useState } from "react";
import { useProtocolStore } from "@/lib/store";
import type { AutoProof, ProofSources } from "@/lib/identity";
import { useT } from "@/lib/i18n/useT";
import { useTData } from "@/lib/i18n/useTData";
import { fmt } from "@/lib/identity";

/**
 * Reúne las fuentes de micropruebas. Cada selector devuelve una referencia
 * estable del store; el objeto combinado se memoriza fuera del selector
 * (regla aprendida: nada de objetos nuevos dentro de un selector).
 */
export function useProofSources(): ProofSources {
  const identity = useProtocolStore((s) => s.identity);
  const log = useProtocolStore((s) => s.log);
  const mealStatus = useProtocolStore((s) => s.mealStatus);
  const spartanCompletedSessions = useProtocolStore((s) => s.spartanCompletedSessions);
  const challenge = useProtocolStore((s) => s.challenge);
  const challengeStartDate = useProtocolStore((s) => s.challengeStartDate);
  const journal = useProtocolStore((s) => s.journal);

  return useMemo(
    () => ({
      identity,
      log,
      mealStatus,
      spartanCompletedSessions,
      challenge,
      challengeStartDate,
      journal,
    }),
    [identity, log, mealStatus, spartanCompletedSessions, challenge, challengeStartDate, journal],
  );
}

/** Evita desajustes de hidratación: el store persistido solo existe en cliente. */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

/** Texto traducido de una microprueba automática. */
export function useAutoProofText() {
  const t = useT();
  const td = useTData();
  return (p: AutoProof): string => {
    switch (p.kind) {
      case "reading":
        return t("identity.p.reading");
      case "sets":
        return fmt(t("identity.p.sets"), { n: p.count ?? 0, x: td(p.detail ?? "") });
      case "meal":
        return fmt(t("identity.p.meal"), { x: t(`identity.slot.${p.detail}`) });
      case "spartan":
        return t("identity.p.spartan");
      case "challenge":
        return fmt(t("identity.p.challenge"), { n: p.count ?? 0 });
      case "journal":
        return t("identity.p.journal");
      case "audit":
        return fmt(t("identity.p.audit"), { x: p.detail ?? "" });
    }
  };
}
