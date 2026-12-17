import posthog from 'posthog-js';

// PostHog analitika (EU cloud) preko /ingest proxyja na vlastitoj domeni.
// Bez ključa ne radi ništa. persistence: 'memory' = bez kolačića/localStoragea (nema cookie bannera).
// Project API key je javni (vidi se u JS-u svake stranice); env varijabla ga može pregaziti.
const key = process.env.NEXT_PUBLIC_POSTHOG_KEY || 'phc_BTMkceB2a86V9ANKNPwizhqaQbhtuhQADmtef6DrcLM2';
if (key && typeof window !== 'undefined') {
  posthog.init(key, {
    api_host: '/ingest',
    ui_host: 'https://eu.posthog.com',
    persistence: 'memory',
    person_profiles: 'identified_only',
    capture_pageview: 'history_change',
    capture_pageleave: true,
    disable_session_recording: true,
    disable_surveys: true,
  });
  posthog.register({ app: 'plaza-info' });
  // Vlasnik: jednom otvori stranicu s ?ja=1 (?ja=0 briše) pa se njegove posjete na ploči broje odvojeno
  try {
    const q = new URLSearchParams(location.search).get('ja');
    if (q === '1') localStorage.setItem('ph_ja', '1'); else if (q === '0') localStorage.removeItem('ph_ja');
    if (localStorage.getItem('ph_ja') === '1') posthog.register({ ja: true });
  } catch { /* localStorage nedostupan */ }
}

export default posthog;
