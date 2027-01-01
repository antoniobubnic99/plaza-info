'use client';

import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useLocale } from 'next-intl';
import { ICONS, ICON_ATTRS, type IconName } from '@/components/ui/icons';
import { beachName, type Beach, type CrowdLevel, type ParkingFeeStatus } from '@/lib/beaches';
import { parkingFeeColor } from '@/lib/beachFilters';
import { getMapStyleUrl, PILOT_CENTER, PILOT_ZOOM } from '@/lib/mapStyle';

export interface MapFocus {
  lng: number;
  lat: number;
  zoom?: number;
  nonce: number;
}

/** Mjesto uz plažu (kafić, WC…) koje je korisnik odabrao u kartici. */
export interface MapPlace {
  icon: IconName;
  label: string;
  lat: number;
  lng: number;
}

interface MapViewProps {
  beaches: Beach[];
  crowdLevels: Record<string, CrowdLevel>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  focus: MapFocus | null;
  userLocation: { lat: number; lng: number } | null;
  /** Klik na „P" marker (stavka 5). Bez handlera parking ostaje neinteraktivan (mini-karta). */
  onSelectParking?: (beachId: string) => void;
  /** Plaža čiji je parking trenutno otvoren — istaknuti njegov marker. */
  selectedParkingId?: string | null;
  place?: MapPlace | null;
}

// Ispod ovog zooma parkinzi i nazivi bi prekrili plaže (844 markera na cijeloj obali).
const DETAIL_ZOOM = 12;
const LABEL_ZOOM = 13;

const METER_HTML = '<span class="crowd-meter"><i></i><i></i><i></i></span>';

const iconHtml = (name: IconName) => `<svg ${ICON_ATTRS} width="20" height="20">${ICONS[name]}</svg>`;

function makeLabelEl(text: string): HTMLSpanElement {
  const label = document.createElement('span');
  label.className = 'map-label';
  label.textContent = text; // naziv iz baze → nikad kroz innerHTML
  return label;
}

/**
 * Izgled markera plaže prema stanju: odabrana = plavi krug s valom, poznata gužva = stupići
 * u boji razine, inače mala točka. MapLibre drži svoje klase i transform na istom elementu,
 * pa se mijenjaju samo naše klase i sadržaj.
 */
function paintBeachMarker(el: HTMLElement, name: string, crowd: CrowdLevel | undefined, selected: boolean) {
  const look = selected ? 'selected' : (crowd ?? 'none');
  if (el.dataset.look === look) return;
  el.dataset.look = look;
  el.dataset.selected = String(selected);
  if (crowd) el.dataset.level = crowd;
  else delete el.dataset.level;
  const badge = selected || crowd != null;
  el.classList.toggle('map-badge', badge);
  el.classList.toggle('map-dot', !badge);
  el.innerHTML = selected ? iconHtml('wave') : crowd ? METER_HTML : '';
  if (!selected && crowd) el.querySelector<HTMLElement>('.crowd-meter')!.dataset.level = crowd;
  el.append(makeLabelEl(name));
}

// Parking marker: „P" kvadratić, vizualno različit od okruglih markera plaža.
// Boja nosi naplatu (zeleno besplatno / smeđe naplata / plavo nepoznato).
function makeParkingMarkerEl(fee: ParkingFeeStatus, clickable: boolean): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'map-parking';
  el.textContent = 'P';
  el.style.background = parkingFeeColor(fee);
  el.style.cursor = clickable ? 'pointer' : 'default';
  return el;
}

export default function MapView({
  beaches,
  crowdLevels,
  selectedId,
  onSelect,
  focus,
  userLocation,
  onSelectParking,
  selectedParkingId = null,
  place = null,
}: MapViewProps) {
  const locale = useLocale();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const parkingMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const placeMarkerRef = useRef<maplibregl.Marker | null>(null);
  const onSelectRef = useRef(onSelect);
  const onSelectParkingRef = useRef(onSelectParking);

  // Drži zadnji onSelect u refu (izbjegava presoždavanje markera na svaki render).
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    onSelectParkingRef.current = onSelectParking;
  }, [onSelectParking]);

  // Init karte (jednom).
  useEffect(() => {
    if (mapRef.current || !containerRef.current) return;
    const markers = markersRef.current;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: getMapStyleUrl(),
      center: PILOT_CENTER,
      zoom: PILOT_ZOOM,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    mapRef.current = map;
    const container = map.getContainer();
    const syncZoomClasses = () => {
      container.classList.toggle('map-far', map.getZoom() < DETAIL_ZOOM);
      container.classList.toggle('map-close', map.getZoom() >= LABEL_ZOOM);
    };
    syncZoomClasses();
    map.on('zoom', syncZoomClasses);
    const parkingMarkers = parkingMarkersRef.current;
    return () => {
      map.remove();
      mapRef.current = null;
      markers.clear();
      parkingMarkers.clear();
    };
  }, []);

  // Sinkroniziraj markere s trenutnim (filtriranim) skupom plaža.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = markersRef.current;
    const nextIds = new Set(beaches.map((b) => b.id));

    // Ukloni markere kojih više nema.
    for (const [id, marker] of markers) {
      if (!nextIds.has(id)) {
        marker.remove();
        markers.delete(id);
      }
    }

    // Dodaj nove.
    for (const beach of beaches) {
      if (markers.has(beach.id)) continue;
      const el = document.createElement('div');
      el.title = beachName(beach, locale);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectRef.current(beach.id);
      });
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([beach.lng, beach.lat])
        .addTo(map);
      markers.set(beach.id, marker);
    }
  }, [beaches, locale]);

  // Gužva i odabir mijenjaju samo izgled markera, ne i njihov skup.
  useEffect(() => {
    for (const beach of beaches) {
      const el = markersRef.current.get(beach.id)?.getElement();
      if (el) {
        paintBeachMarker(el, beachName(beach, locale), crowdLevels[beach.id], beach.id === selectedId);
      }
    }
  }, [beaches, crowdLevels, selectedId, locale]);

  // Sinkroniziraj parking markere (samo za plaže koje imaju parking koordinate).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = parkingMarkersRef.current;
    const withParking = beaches.filter((b) => b.parkingLat != null && b.parkingLng != null);
    const nextIds = new Set(withParking.map((b) => b.id));

    for (const [id, marker] of markers) {
      if (!nextIds.has(id)) {
        marker.remove();
        markers.delete(id);
      }
    }

    for (const beach of withParking) {
      const existing = markers.get(beach.id);
      if (existing) {
        // Naplata se može promijeniti (backfill/moderacija) → osvježi boju bez presoždavanja.
        existing.getElement().style.background = parkingFeeColor(beach.parkingFeeStatus);
        continue;
      }
      const el = makeParkingMarkerEl(beach.parkingFeeStatus, onSelectParkingRef.current != null);
      el.addEventListener('click', (e) => {
        e.stopPropagation(); // inače klik propadne na marker plaže ispod
        onSelectParkingRef.current?.(beach.id);
      });
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([beach.parkingLng as number, beach.parkingLat as number])
        .addTo(map);
      markers.set(beach.id, marker);
    }
  }, [beaches]);

  // Istakni marker parkinga koji je otvoren u panelu.
  useEffect(() => {
    for (const [id, marker] of parkingMarkersRef.current) {
      marker.getElement().dataset.selected = String(id === selectedParkingId);
    }
  }, [selectedParkingId, beaches]);

  // Marker odabranog mjesta uz plažu.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !place) return;
    const el = document.createElement('div');
    el.className = 'map-badge';
    el.dataset.place = 'true';
    el.innerHTML = iconHtml(place.icon);
    el.append(makeLabelEl(place.label));
    placeMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([place.lng, place.lat])
      .addTo(map);
    return () => {
      placeMarkerRef.current?.remove();
      placeMarkerRef.current = null;
    };
  }, [place]);

  // FlyTo na promjenu fokusa.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;
    map.flyTo({
      center: [focus.lng, focus.lat],
      zoom: focus.zoom ?? Math.max(map.getZoom(), 13),
      duration: 900,
      essential: true,
    });
  }, [focus]);

  // Marker korisnikove lokacije.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!userLocation) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }
    const el = document.createElement('div');
    el.className = 'map-user';
    userMarkerRef.current?.remove();
    userMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([userLocation.lng, userLocation.lat])
      .addTo(map);
  }, [userLocation]);

  return <div ref={containerRef} className="h-full w-full" />;
}
