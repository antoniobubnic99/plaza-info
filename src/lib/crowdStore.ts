'use client';

// PlažaInfo — jedan izvor žive gužve za cijeli klijent.
//
// Karta, popis i otvoreni panel čitaju isti snimak; jedan interval živi dok postoji
// barem jedan pretplatnik, pa broj zahtjeva ne ovisi o broju komponenti.

import { useSyncExternalStore } from 'react';
import type { CrowdLevel } from './beaches';
import { getCrowdNow, type CrowdReportSummary } from './queries';

const REFRESH_MS = 60_000;
/** Isti prozor kao `crowd_now` (0015) — bitno kad dohvat ne uspijeva pa stanje stari lokalno. */
const WINDOW_MINUTES = 120;

export type CrowdLevels = Readonly<Record<string, CrowdLevel>>;

export interface CrowdInfo extends CrowdReportSummary {
  /** Starost zadnje prijave u minutama, osvježava se svakim ciklusom. */
  minutesAgo: number;
}

type Listener = () => void;
type Infos = Readonly<Record<string, CrowdInfo>>;

/** Stabilne prazne reference — snapshot na serveru i prije prvog dohvata. */
const EMPTY_LEVELS: CrowdLevels = Object.freeze({});
const EMPTY_INFOS: Infos = Object.freeze({});

let raw: Record<string, CrowdReportSummary> = {};
let infos: Infos = EMPTY_INFOS;
let levels: CrowdLevels = EMPTY_LEVELS;
const listeners = new Set<Listener>();
let timer: number | null = null;
let inFlight = false;
let reloadQueued = false;

/** Jednake mape ne smiju stvoriti novu referencu — inače svi markeri re-renderiraju svakih 60 s. */
function isSame(a: CrowdLevels, b: CrowdLevels): boolean {
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;
  return aKeys.every((k) => a[k] === b[k]);
}

function publish() {
  const now = Date.now();
  const nextInfos: Record<string, CrowdInfo> = {};
  const nextLevels: Record<string, CrowdLevel> = {};
  for (const [id, r] of Object.entries(raw)) {
    const age = Math.floor((now - new Date(r.lastReportedAt).getTime()) / 60_000);
    if (age >= WINDOW_MINUTES) continue;
    const prev = infos[id];
    const next: CrowdInfo = { ...r, minutesAgo: Math.max(0, age) };
    const unchanged =
      prev &&
      prev.level === next.level &&
      prev.reporters === next.reporters &&
      prev.onSiteReporters === next.onSiteReporters &&
      prev.minutesAgo === next.minutesAgo;
    nextInfos[id] = unchanged ? prev : next;
    nextLevels[id] = r.level;
  }
  infos = nextInfos;
  if (!isSame(levels, nextLevels)) levels = nextLevels;
  for (const notify of listeners) notify();
}

function load() {
  if (inFlight) return; // spor odgovor ne smije nagomilati zahtjeve
  inFlight = true;
  getCrowdNow()
    .then((next) => {
      raw = next;
    })
    .catch(() => {
      /* prolazni kvar → zadrži zadnje poznato stanje; publish() mu samo ažurira starost */
    })
    .finally(() => {
      inFlight = false;
      publish();
      if (reloadQueued) {
        reloadQueued = false;
        load();
      }
    });
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    load();
    timer = window.setInterval(load, REFRESH_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}

/** Žive razine gužve po plaži (boje markera, popis, filter). */
export function useCrowdLevels(): CrowdLevels {
  return useSyncExternalStore(
    subscribe,
    () => levels,
    () => EMPTY_LEVELS,
  );
}

/** Razina, broj prijava i starost za jednu plažu; null = nema svježe prijave. */
export function useCrowdInfo(beachId: string): CrowdInfo | null {
  return useSyncExternalStore(
    subscribe,
    () => infos[beachId] ?? null,
    () => null,
  );
}

/**
 * Dohvati odmah (nakon vlastite prijave). Stanje računa baza iz svih prijava, pa se
 * vlastiti klik ne upisuje lokalno kao da je jedini.
 */
export function refreshCrowd(): void {
  if (inFlight) reloadQueued = true; // zahtjev u tijeku možda ne sadrži novu prijavu
  else load();
}
