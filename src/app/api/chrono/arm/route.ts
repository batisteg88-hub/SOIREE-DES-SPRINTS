import { NextResponse } from 'next/server';
import {
  buildLanesFromHeat,
  loadHeat,
  readChronoLive,
  requireChronoOfficial,
  writeChronoLive,
} from '@/lib/chrono-server';

export async function POST(request: Request) {
  const auth = await requireChronoOfficial();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  let body: { heatId?: string };
  try {
    body = (await request.json()) as { heatId?: string };
  } catch {
    return NextResponse.json({ ok: false, error: 'JSON invalide.' }, { status: 400 });
  }

  const heatId = body.heatId?.trim();
  if (!heatId) {
    return NextResponse.json(
      { ok: false, error: 'heatId requis.' },
      { status: 400 }
    );
  }

  try {
    const heat = await loadHeat(heatId);
    if (!heat) {
      return NextResponse.json(
        { ok: false, error: 'Série introuvable.' },
        { status: 404 }
      );
    }
    const prev = await readChronoLive();
    if (prev.phase === 'running') {
      return NextResponse.json(
        {
          ok: false,
          error: 'Course en cours — terminez ou annulez avant de changer de série.',
        },
        { status: 409 }
      );
    }

    const lanes = buildLanesFromHeat(heat, prev);
    const live = {
      ...prev,
      heatId: heat.id,
      heatNumber: Number(heat.number) || null,
      event: heat.event || null,
      gender: heat.gender || null,
      phase: 'armed' as const,
      sessionToken: null,
      startedAtMs: null,
      armedAt: new Date().toISOString(),
      lanes,
    };
    await writeChronoLive(live);
    return NextResponse.json({ ok: true, live });
  } catch (e) {
    console.error('chrono/arm', e);
    return NextResponse.json(
      { ok: false, error: 'Armement impossible.' },
      { status: 500 }
    );
  }
}
