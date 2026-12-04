'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Loader2 } from 'lucide-react';

type StationQrProps = {
  url: string;
  size?: number;
  className?: string;
  alt?: string;
};

/** Client-side QR — never sends the check-in URL to a third party. */
export function StationQr({
  url,
  size = 220,
  className,
  alt = 'QR unique d’émargement',
}: StationQrProps) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!url) {
      setSrc(null);
      return;
    }
    void QRCode.toDataURL(url, {
      width: size,
      margin: 2,
      errorCorrectionLevel: 'M',
    }).then((dataUrl) => {
      if (cancelled) return;
      setSrc(dataUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [url, size]);

  if (!src) {
    return (
      <div
        className={
          className ||
          'w-44 h-44 rounded-2xl border border-dashed border-slate-200 flex items-center justify-center'
        }
      >
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} width={size} height={size} className={className} />;
}

export async function buildStationQrDataUrl(
  url: string,
  size = 480
): Promise<string> {
  return QRCode.toDataURL(url, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
}
