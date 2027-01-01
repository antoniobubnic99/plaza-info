import type { CrowdLevel } from '@/lib/beaches';

/** Tri stupića gužve — razina se čita i bez boje (daltonizam, sunce na ekranu). */
export default function CrowdMeter({
  level,
  size = 'sm',
}: {
  level: CrowdLevel | null;
  size?: 'sm' | 'lg';
}) {
  return (
    <span aria-hidden className="crowd-meter" data-level={level ?? 'none'} data-size={size}>
      <i />
      <i />
      <i />
    </span>
  );
}
