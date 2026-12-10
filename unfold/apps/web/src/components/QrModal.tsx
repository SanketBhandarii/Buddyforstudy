// "Try now" on a desktop: a QR code that opens the camera on a phone, or carry on here.
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Icon } from './Icon';
import { useDialog } from './a11y/useDialog';

export function QrModal({ open, url, onClose, onContinue }: { open: boolean; url: string; onClose: () => void; onContinue: () => void }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    if (!open) return;
    QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#2d2d2d', light: '#ffffff' } }).then(setSvg).catch(() => setSvg(''));
  }, [open, url]);
  const box = useDialog<HTMLDivElement>(onClose, open);
  if (!open) return null;
  return (
    <div className="modal-back" onClick={onClose}>
      <div ref={box} className="modal-card enter" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="qr-title">
        <span className="tape" aria-hidden="true" />
        <h2 id="qr-title">Try it on your phone<span className="marker-dot" aria-hidden="true">.</span></h2>
        <p className="muted">Scan this code with your phone. Then point the camera at a textbook page.</p>
        <div className="qr" role="img" aria-label={`QR code that opens ${url.replace(/^https?:\/\//, '')}`} dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="muted small">{url.replace(/^https?:\/\//, '')}</p>
        <div className="modal-actions">
          <button className="primary" onClick={onContinue}><Icon name="camera" size={22} /> Use this computer</button>
          <button className="link" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
