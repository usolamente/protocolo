"use client";

import { useEffect, useState } from "react";
import { useProtocolStore } from "@/lib/store";
import { useT } from "@/lib/i18n/useT";

export function StoicJournal() {
  const t = useT();
  const today = useProtocolStore((s) => s.getTodayJournal());
  const save = useProtocolStore((s) => s.saveJournal);

  const [stoic, setStoic] = useState("");
  const [serenity, setSerenity] = useState("");
  const [mounted, setMounted] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    setMounted(true);
    setStoic(today?.stoic ?? "");
    setSerenity(today?.serenity ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = () => {
    save({ stoic, serenity });
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1800);
  };

  if (!mounted) return null;

  return (
    <div className="space-y-5">
      {/* Oración de la Serenidad */}
      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <p className="eyebrow text-sage-300">{t("care.serenityEyebrow")}</p>
        </div>
        <blockquote className="font-display italic text-bone-200 text-sm leading-relaxed border-l border-sage-700 pl-3 mb-3">
          {t("care.serenityPrompt")}
        </blockquote>
        <textarea
          value={serenity}
          onChange={(e) => setSerenity(e.target.value)}
          rows={3}
          placeholder={t("care.serenityPlaceholder")}
          className="resize-none !text-sm leading-relaxed"
        />
      </div>

      <div className="rule" aria-hidden />

      {/* Diario estoico */}
      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <p className="eyebrow text-terra-300">{t("care.stoicEyebrow")}</p>
        </div>
        <p className="text-xs text-bone-400 leading-relaxed mb-3">
          {t("care.stoicPrompt")}
        </p>
        <textarea
          value={stoic}
          onChange={(e) => setStoic(e.target.value)}
          rows={5}
          placeholder="Premeditatio malorum…"
          className="resize-none !text-sm leading-relaxed"
        />
      </div>

      <button onClick={handleSave} className="btn btn-primary w-full">
        {savedFlash ? t("care.journalSaved") : t("care.journalSave")}
      </button>
    </div>
  );
}
