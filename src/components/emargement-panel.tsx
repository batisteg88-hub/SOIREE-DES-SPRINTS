'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ClipboardCheck,
  QrCode,
  Search,
  UserCheck,
  UserX,
  RotateCcw,
  Loader2,
  Save,
  Clock,
  Printer,
} from 'lucide-react';
import type { AppConfig, Heat, Swimmer } from '@/types';
import { useAttendance } from '@/hooks/use-attendance';
import {
  labelAttendanceStatus,
  stationCheckInUrl,
} from '@/lib/attendance';
import { StationQr, buildStationQrDataUrl } from '@/components/station-qr';
import { showCustomAlert } from '@/lib/alerts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

type EmargementPanelProps = {
  swimmers: Swimmer[] | null;
  heats: Heat[];
  results: Record<string, string>;
  activeHeatId: string | null;
  appConfig?: AppConfig | null;
};

function normalizeFrenchTime(raw: string): string | null {
  const cleaned = raw.trim().replace('h', ':').replace('H', ':');
  const m = cleaned.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function EmargementPanel({
  swimmers,
  heats,
  results,
  activeHeatId,
  appConfig,
}: EmargementPanelProps) {
  const { rows, stats, isLoading, markAttendance, saveCutoff, runAutoAbsent } =
    useAttendance({
      swimmers,
      heats,
      results,
      activeHeatId,
      appConfig,
    });

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending' | 'present' | 'absent'>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [cutoff, setCutoff] = useState(appConfig?.attendanceCutoffTime || '18:30');
  const [autoEnabled, setAutoEnabled] = useState(
    !!appConfig?.attendanceAutoAbsentEnabled
  );
  const [stationUrl, setStationUrl] = useState('');

  useEffect(() => {
    if (appConfig?.attendanceCutoffTime) setCutoff(appConfig.attendanceCutoffTime);
    setAutoEnabled(!!appConfig?.attendanceAutoAbsentEnabled);
  }, [appConfig?.attendanceCutoffTime, appConfig?.attendanceAutoAbsentEnabled]);

  useEffect(() => {
    setStationUrl(stationCheckInUrl());
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== 'all' && r.status !== filter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.team || '').toLowerCase().includes(q) ||
        r.events.some((e) => e.toLowerCase().includes(q))
      );
    });
  }, [rows, search, filter]);

  const act = async (
    personKey: string,
    status: 'present' | 'absent' | 'pending'
  ) => {
    setBusyKey(personKey);
    try {
      const res = await markAttendance(personKey, status, 'manual');
      if (!res.ok) {
        showCustomAlert(res.error || 'Échec.', 'error');
        return;
      }
      if (status === 'present') showCustomAlert('Présence validée.', 'success');
      else if (status === 'absent')
        showCustomAlert('Absent — retiré des séries non courues.', 'warning');
      else showCustomAlert('Remis en attente.', 'success');
    } finally {
      setBusyKey(null);
    }
  };

  const onSaveCutoff = () => {
    const normalized = normalizeFrenchTime(cutoff);
    if (!normalized) {
      showCustomAlert('Heure invalide — format 24h attendu (ex. 18:30).', 'warning');
      return;
    }
    setCutoff(normalized);
    saveCutoff(normalized, autoEnabled);
  };

  const printStationQr = async () => {
    if (!stationUrl) return;
    let img: string;
    try {
      img = await buildStationQrDataUrl(stationUrl, 480);
    } catch {
      showCustomAlert('Impossible de générer le QR localement.', 'error');
      return;
    }
    const w = window.open('', '_blank', 'noopener,noreferrer,width=520,height=720');
    if (!w) {
      showCustomAlert('Autorisez les pop-ups pour imprimer le QR.', 'warning');
      return;
    }
    w.document.write(`<!doctype html><html lang="fr"><head><title>QR Émargement</title>
      <style>
        body{font-family:system-ui,sans-serif;text-align:center;padding:32px;color:#0f172a}
        h1{font-size:22px;letter-spacing:.04em;text-transform:uppercase;margin:0 0 8px}
        p{color:#475569;margin:0 0 20px}
        img{width:360px;height:360px;border:1px solid #e2e8f0;border-radius:16px}
        code{font-size:12px;word-break:break-all;color:#64748b}
      </style></head><body>
      <h1>Soirée des Sprints — Émargement</h1>
      <p>Scannez pour valider votre présence</p>
      <img src="${img}" alt="QR émargement" />
      <p style="margin-top:16px"><code>${stationUrl}</code></p>
      <script>window.onload=()=>setTimeout(()=>window.print(),250)</script>
      </body></html>`);
    w.document.close();
  };

  return (
    <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <Card className="bg-white border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="bg-slate-50 border-b p-4">
          <CardTitle className="text-lg font-black flex items-center gap-2 text-slate-800 uppercase tracking-tight">
            <ClipboardCheck className="w-5 h-5 text-emerald-600" />
            Émargement — édition en cours
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 md:p-6 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'Inscrits', value: stats.total, className: 'bg-slate-50 border-slate-200' },
              { label: 'Présents', value: stats.present, className: 'bg-emerald-50 border-emerald-200' },
              { label: 'Absents', value: stats.absent, className: 'bg-red-50 border-red-200' },
              { label: 'En attente', value: stats.pending, className: 'bg-amber-50 border-amber-200' },
            ].map((s) => (
              <div
                key={s.label}
                className={`rounded-xl border px-3 py-3 ${s.className}`}
              >
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                  {s.label}
                </p>
                <p className="text-2xl font-black text-slate-900 mt-0.5">{s.value}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4 md:p-5">
            <div className="flex flex-col md:flex-row gap-5 md:items-center">
              <div className="shrink-0 mx-auto md:mx-0">
                {stationUrl ? (
                  <StationQr
                    url={stationUrl}
                    size={220}
                    className="w-44 h-44 rounded-2xl border border-emerald-100 bg-white shadow-sm"
                  />
                ) : (
                  <div className="w-44 h-44 rounded-2xl border border-dashed border-slate-200 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
                  </div>
                )}
              </div>
              <div className="flex-1 space-y-2 text-center md:text-left">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-700/80 flex items-center justify-center md:justify-start gap-1.5">
                  <QrCode className="w-3.5 h-3.5" />
                  QR unique — à imprimer
                </p>
                <h3 className="text-lg font-black uppercase tracking-tight text-slate-900">
                  Accueil compétition
                </h3>
                <p className="text-sm text-slate-600 max-w-xl">
                  Un seul QR pour tout le monde. Au scan : nageur déjà connecté → présence
                  validée tout de suite ; sinon → demande de{' '}
                  <span className="font-semibold text-slate-800">connexion</span> (pas
                  d’inscription), puis validation automatique.
                </p>
                <p className="text-[11px] font-mono text-slate-500 break-all">{stationUrl}</p>
                <div className="flex flex-wrap gap-2 justify-center md:justify-start pt-1">
                  <Button type="button" className="h-10 font-bold" onClick={printStationQr}>
                    <Printer className="w-4 h-4 mr-1.5" />
                    Imprimer le QR
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 font-bold"
                    onClick={() => {
                      if (!stationUrl) return;
                      void navigator.clipboard?.writeText(stationUrl);
                      showCustomAlert('Lien d’émargement copié.', 'success');
                    }}
                  >
                    Copier le lien
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-600" />
              <p className="text-xs font-black uppercase tracking-wider text-slate-700">
                Coupure automatique
              </p>
            </div>
            <p className="text-sm text-slate-600">
              Après cette heure (format 24h), les nageurs encore « en attente » passent
              absents et sont retirés des séries non courues. Un retardataire peut être
              remis présent tant que sa course n’a pas été disputée.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-500">
                  Heure limite (24h)
                </Label>
                <Input
                  type="text"
                  inputMode="numeric"
                  lang="fr-FR"
                  placeholder="18:30"
                  value={cutoff}
                  onChange={(e) => setCutoff(e.target.value)}
                  onBlur={() => {
                    const n = normalizeFrenchTime(cutoff);
                    if (n) setCutoff(n);
                  }}
                  className="h-10 w-28 bg-white font-mono"
                  aria-label="Heure limite au format 24 heures"
                />
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 h-10">
                <Switch
                  id="auto-absent"
                  checked={autoEnabled}
                  onCheckedChange={setAutoEnabled}
                />
                <Label htmlFor="auto-absent" className="text-xs font-bold text-slate-700">
                  Auto-absent
                </Label>
              </div>
              <Button type="button" className="h-10 font-bold" onClick={onSaveCutoff}>
                <Save className="w-4 h-4 mr-1.5" />
                Enregistrer
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-10 font-bold"
                onClick={() => void runAutoAbsent()}
              >
                Appliquer maintenant
              </Button>
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-3 md:items-center">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un nageur, une équipe, une épreuve…"
                className="pl-9 h-10 bg-white"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', 'Tous'],
                  ['pending', 'Attente'],
                  ['present', 'Présents'],
                  ['absent', 'Absents'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                    filter === id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin" />
              Chargement…
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-center text-sm text-slate-500 py-10 font-medium">
              Aucun nageur à afficher.
            </p>
          ) : (
            <ul className="divide-y border border-slate-200 rounded-2xl overflow-hidden bg-white">
              {filtered.map((row) => {
                const busy = busyKey === row.personKey;
                return (
                  <li
                    key={row.personKey}
                    className="px-3 md:px-4 py-3 flex flex-col lg:flex-row lg:items-center gap-3"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-black uppercase tracking-tight text-slate-900">
                          {row.lastName} {row.firstName}
                        </p>
                        <span
                          className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                            row.status === 'present'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : row.status === 'absent'
                                ? 'bg-red-50 text-red-800 border-red-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {labelAttendanceStatus(row.status)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {row.team || 'Indépendant'} · {row.events.join(' · ')}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      {row.status !== 'present' && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          className="h-8 text-[10px] font-black uppercase tracking-wider bg-emerald-600 hover:bg-emerald-700"
                          onClick={() => void act(row.personKey, 'present')}
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5 mr-1" />
                          )}
                          Présent
                        </Button>
                      )}
                      {row.status !== 'absent' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          className="h-8 text-[10px] font-black uppercase tracking-wider border-red-200 text-red-700"
                          onClick={() => void act(row.personKey, 'absent')}
                        >
                          <UserX className="w-3.5 h-3.5 mr-1" /> Absent
                        </Button>
                      )}
                      {row.status !== 'pending' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          className="h-8 text-[10px] font-black uppercase tracking-wider"
                          onClick={() => void act(row.personKey, 'pending')}
                        >
                          <RotateCcw className="w-3.5 h-3.5 mr-1" /> Annuler
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
