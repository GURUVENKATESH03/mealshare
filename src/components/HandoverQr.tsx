import { useEffect, useState } from 'react';
import { toDataURL } from 'qrcode';

export function HandoverQr({ code }: { code: string }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    let active = true; setImage('');
    if (/^\d{6}$/.test(code)) void toDataURL(code, { width: 160, margin: 4, errorCorrectionLevel: 'M' }).then(value => { if (active) setImage(value); }).catch(() => {});
    return () => { active = false; };
  }, [code]);
  return image ? <figure className="mt-3"><img src={image} width={160} height={160} alt="QR code containing the six-digit handover code" /><figcaption className="mt-1 text-xs text-coffee-light">Show the donor this QR or the code above. Keep it private until handover.</figcaption></figure> : null;
}
