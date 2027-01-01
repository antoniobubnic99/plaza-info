import { ICONS, type IconName } from './icons';

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
}

/** Ukrasna ikona — uvijek uz tekst ili `aria-label` na roditelju. */
export default function Icon({ name, size = 20, className = '' }: IconProps) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      // Konstante iz icons.ts, nikad korisnički unos.
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}
