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
}

export default posthog;
