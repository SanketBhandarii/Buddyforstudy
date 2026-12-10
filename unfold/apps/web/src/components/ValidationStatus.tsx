// Trust, made visible: a quiet seal that says how the scene was checked against the page, with the checks behind it.
import { useState } from 'react';
import { useStore } from '../lib/store';
import { Icon } from './Icon';
import { useDialog } from './a11y/useDialog';

function ChecksSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const box = useDialog<HTMLDivElement>(onClose);
  return (
    <div className="sheet" onClick={onClose}>
      <div ref={box} className="sheet-body" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="checks-title">{children}</div>
    </div>
  );
}

const LABEL: Record<string, { text: string; cls: string }> = {
  'verified-page': { text: 'Checked against the page', cls: 'ok' },
  'checked-independently': { text: 'Checked with a second method', cls: 'ok' },
  faithful: { text: 'Matches the page', cls: 'ok' },
  unverified: { text: 'Not checked yet', cls: 'warn' },
  failed: { text: 'A check failed', cls: 'bad' },
};

export function ValidationStatus({ compact = false }: { compact?: boolean }) {
  const v = useStore((s) => s.verification);
  const status = useStore((s) => s.status);
  const quick = useStore((s) => s.quickPartial);
  const [open, setOpen] = useState(false);
  if (!v) return status === 'generating' ? <span className="seal pending" title="Checking against the page" role="img" aria-label="Checking against the page"><span className="seal-dot" /></span> : null;
  const l = LABEL[v.status] ?? LABEL.unverified!;
  const lowConfidence = typeof quick?.confidence === 'number' && quick.confidence < 0.6;
  const glyph = <Icon name={l.cls === 'ok' ? 'check' : l.cls === 'bad' ? 'cross' : 'question'} size={18} />;
  return (
    <>
      <button className={`seal ${l.cls}`} onClick={() => setOpen(true)} aria-label={compact ? `${l.text}: see the checks` : undefined} aria-haspopup="dialog" title={l.text}>{glyph}{compact ? '' : ` ${l.text}`}</button>
      {open && (
        <ChecksSheet onClose={() => setOpen(false)}>
            <h2 id="checks-title" className="sheet-title">{l.text}</h2>
            <p>{v.summary}{v.repaired ? ' I fixed a part that did not match the page before you saw it.' : ''}</p>
            {lowConfidence && <p className="muted">I am not sure that I read this page correctly.</p>}
            <ul className="checks">
              {v.checks.map((c, i) => (
                <li key={i} className={c.pass ? 'pass' : 'fail'}>
                  <b><Icon name={c.pass ? 'check' : 'cross'} size={14} /> {c.name}</b> <span className="muted">({c.method === 'page-answer' ? 'page answer' : c.method})</span>
                  {c.expected !== undefined && <div>expected <code>{String(c.expected)}</code>{c.got !== undefined && <> · got <code>{String(c.got)}</code></>}</div>}
                  <div className="muted">{c.detail}</div>
                </li>
              ))}
              {v.checks.length === 0 && <li className="muted">This page has no numbers to check.</li>}
            </ul>
            <button className="primary" onClick={() => setOpen(false)}>Close</button>
        </ChecksSheet>
      )}
    </>
  );
}
