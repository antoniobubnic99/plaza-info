// PlažaInfo — klijentski helperi za prijavu gužve.
// Upis ide preko servera (/api/crowd → service_role); čitanje preko crowdStore.
import type { CrowdLevel } from './beaches';
import type { GeoPoint } from './geolocate';

const DEVICE_KEY = 'plaza_device_hash';

/** Rezerva kad je localStorage blokiran: oznaka vrijedi dok je stranica otvorena. */
let memoryHash: string | null = null;

/** Stabilni anonimni identifikator uređaja (anti-spam), perzistiran u localStorage. */
export function getDeviceHash(): string {
  if (typeof window === 'undefined') return '';
  try {
    let h = window.localStorage.getItem(DEVICE_KEY);
    if (!h) {
      h = crypto.randomUUID();
      window.localStorage.setItem(DEVICE_KEY, h);
    }
    return h;
  } catch {
    memoryHash ??= crypto.randomUUID();
    return memoryHash;
  }
}

export type ReportResult =
  | { ok: true; onSite: boolean }
  | { ok: false; reason: 'limited' | 'failed' };

/** Šalje prijavu gužve; `position` samo kad posjetitelj potvrđuje da je na plaži. */
export async function reportCrowd(
  beachId: string,
  level: CrowdLevel,
  position?: GeoPoint,
): Promise<ReportResult> {
  try {
    const res = await fetch('/api/crowd', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ beachId, level, deviceHash: getDeviceHash(), position }),
    });
    if (!res.ok) return { ok: false, reason: res.status === 429 ? 'limited' : 'failed' };
    const body = (await res.json()) as { onSite?: boolean };
    return { ok: true, onSite: body.onSite === true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
