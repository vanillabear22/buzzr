import { create } from 'qrcode';
import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { modulesToPath } from './matrix';

/** Тихая зона по спецификации QR — 4 модуля. */
const QUIET_ZONE = 4;

interface QrCodeProps {
  value: string;
  /** Подпись для скринридеров. */
  label: string;
  className?: string;
}

/** QR как SVG, без сети и без innerHTML. Контраст всегда тёмное на светлом: так сканируется надёжнее. */
export function QrCode({ value, label, className }: QrCodeProps) {
  const { size, path } = useMemo(() => {
    const { modules } = create(value, { errorCorrectionLevel: 'M' });
    return { size: modules.size, path: modulesToPath(modules.size, modules.data) };
  }, [value]);
  const total = size + QUIET_ZONE * 2;

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${total} ${total}`}
      shapeRendering="crispEdges"
      className={cn('block aspect-square h-auto w-full rounded-lg', className)}
    >
      <rect width={total} height={total} className="fill-paper" />
      <path transform={`translate(${QUIET_ZONE} ${QUIET_ZONE})`} d={path} className="fill-ink" />
    </svg>
  );
}
