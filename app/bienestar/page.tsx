"use client";

import { useT } from "@/lib/i18n/useT";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/Card";
import { ModuleRole } from "@/components/layout/ModuleRole";
import { BreathingTimer } from "@/components/wellness/BreathingTimer";
import { StoicJournal } from "@/components/wellness/StoicJournal";
import { ThermalTimer } from "@/components/wellness/ThermalTimer";
import { BackCare } from "@/components/wellness/BackCare";
import { DataManager } from "@/components/wellness/DataManager";
import { IdentityCare } from "@/components/identity/IdentityCare";

export default function BienestarPage() {
  const t = useT();
  return (
    <>
      <PageHeader
        eyebrowKey="care.eyebrow"
        titleKey="care.title"
        subtitleKey="care.subtitle"
        numeral="∞"
      />

      <div className="px-5 py-6 space-y-5">
        <ModuleRole
          accent="sage"
          roleKey="care.role"
          textKey="care.roleText"
        />

        {/* Arquitectura de identidad · narrativa, auditoría y micropruebas */}
        <IdentityCare />

        {/* Respiración 3-6 */}
        <Card>
          <header className="mb-2">
            <p className="eyebrow text-sage-300">{t("care.breathEyebrow")}</p>
            <h2 className="font-display text-xl font-light text-bone-50 mt-1">
              {t("care.breathTitle")}
            </h2>
            <p className="text-xs text-bone-300 mt-2 leading-relaxed">
              {t("care.breathText")}
            </p>
          </header>
          <BreathingTimer />
        </Card>

        {/* Diario estoico */}
        <Card>
          <header className="mb-4">
            <p className="eyebrow text-bone-300">{t("care.journalEyebrow")}</p>
            <h2 className="font-display text-xl font-light text-bone-50 mt-1">
              {t("care.journalTitle")}
            </h2>
          </header>
          <StoicJournal />
        </Card>

        {/* Termoterapia */}
        <Card>
          <header className="mb-4">
            <p className="eyebrow text-terra-300">{t("care.thermoEyebrow")}</p>
            <h2 className="font-display text-xl font-light text-bone-50 mt-1">
              {t("care.thermoTitle")}
            </h2>
            <p className="text-xs text-bone-300 mt-2 leading-relaxed">
              {t("care.thermoText")}
            </p>
          </header>
          <div className="space-y-3">
            <ThermalTimer
              title={t("care.saunaTitle")}
              subtitle={t("care.saunaSub")}
              defaultSeconds={13 * 60}
              minSeconds={5 * 60}
              maxSeconds={20 * 60}
              step={60}
              accent="sauna"
            />
            <ThermalTimer
              title={t("care.poolTitle")}
              subtitle={t("care.poolSub")}
              defaultSeconds={5 * 60}
              minSeconds={60}
              maxSeconds={15 * 60}
              step={60}
              accent="pool"
            />
          </div>
        </Card>

        <BackCare />

        <DataManager />
      </div>
    </>
  );
}
