import { NextResponse } from 'next/server';
import { z } from 'zod';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { checkRateLimit, tooManyRequests } from '@/lib/rateLimit';

// Prijava gužve MORA ići serverski: crowd_reports nema anon/authenticated grant,
// a `report_crowd` (0015) smije zvati samo service_role.
export const runtime = 'nodejs';

const bodySchema = z.object({
  beachId: z.string().uuid(),
  level: z.enum(['empty', 'moderate', 'packed']),
  // Obavezno: po uređaju se broji samo zadnja prijava.
  deviceHash: z.string().min(8).max(128),
  // Samo kad posjetitelj potvrđuje da je na plaži. Koordinate se ne spremaju.
  position: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      accuracy: z.number().min(0),
    })
    .optional(),
});

export async function POST(request: Request) {
  if (!supabaseAdmin) {
    return NextResponse.json({ error: 'server_not_configured' }, { status: 503 });
  }

  // Anoniman endpoint koji piše u bazu — kvota ide PRIJE parsiranja tijela.
  const rl = await checkRateLimit(request, 'crowd');
  if (!rl.allowed) return tooManyRequests(rl);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_body', details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const { beachId, level, deviceHash, position } = parsed.data;

  // Oznaku uređaja šalje klijent pa se može izmisliti — zato i kvota po IP-u za ovu plažu.
  const beachRl = await checkRateLimit(request, 'crowd-beach', beachId);
  if (!beachRl.allowed) return tooManyRequests(beachRl);

  const { data, error } = await supabaseAdmin.rpc('report_crowd', {
    p_beach_id: beachId,
    p_level: level,
    p_device_hash: deviceHash,
    p_lat: position?.lat ?? null,
    p_lng: position?.lng ?? null,
    p_accuracy_m: position?.accuracy ?? null,
  });

  if (error) {
    console.error('[api/crowd] report_crowd:', error.message);
    return NextResponse.json({ error: 'insert_failed' }, { status: 500 });
  }
  if (data === null) {
    return NextResponse.json({ error: 'beach_not_found' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, onSite: data === true }, { status: 201 });
}
