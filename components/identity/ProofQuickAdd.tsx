"use client";

import { useState } from "react";
import { useProtocolStore } from "@/lib/store";
import { useT } from "@/lib/i18n/useT";

/** Entrada rápida de una microprueba manual ("en tiempo real"). */
export function ProofQuickAdd({ onAdded }: { onAdded?: () => void }) {
  const t = useT();
  const addProof = useProtocolStore((s) => s.addProof);
  const [text, setText] = useState("");

  const submit = () => {
    if (!text.trim()) return;
    addProof(text);
    setText("");
    onAdded?.();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex gap-2"
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("identity.proofPlaceholder")}
        className="!text-sm flex-1 min-w-0"
      />
      <button type="submit" disabled={!text.trim()} className="btn btn-primary shrink-0 !px-4">
        +
      </button>
    </form>
  );
}
