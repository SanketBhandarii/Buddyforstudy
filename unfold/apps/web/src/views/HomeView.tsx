// Unfold landing page: 100% light cream mode, clear straightforward English, no riddles,
// crisp contrast buttons, and original Unfold layout.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { QrModal } from '../components/QrModal';
import { SiteFooter } from '../components/SiteShell';
import { getCatalog, peekCatalog, type Catalog } from '../lib/books';
import { HomeHeader } from '../components/home/HomeHeader';
import { Icon } from '../components/Icon';
import { Link } from '../lib/nav';
import { DEPARTMENTS, inDepartment } from './books/subjects';
import '../home.css';

const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const PHONE = COARSE || (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));

type Props = { onScan: () => void; onPhoto: (file: File) => void; onOpen: (id: string) => void };

const DEPT_TOPICS: Record<string, string> = {
  cse: 'Computer Networks, Operating Systems, Data Structures & AI',
  it: 'Python Programming, Data Science & Software Systems',
  me: 'Engineering Mechanics, Statics, Fluid Mechanics & Thermodynamics',
  ee: 'Electrical Signals, DC/AC Circuits & Electromagnetism',
  ece: 'Phasors, Vector Calculus & Wave Propagation',
  ce: 'Structural Statics, Fluid Hydraulics & Statistics',
  che: 'Thermochemistry, Reaction Kinetics & Electrochemistry',
};

const STEPS = [
  {
    n: '01',
    title: 'Read complete books from Chapter 1',
    desc: 'Open full engineering textbooks in a two-page layout with smooth page turning and chapter navigation.',
  },
  {
    n: '02',
    title: 'Animate diagrams on left or right pages',
    desc: 'Click either the left or right page in a spread to turn any schematic or chart into an interactive simulation.',
  },
  {
    n: '03',
    title: 'Spin 3D models & ask the AI tutor',
    desc: 'Explore 3D engineering parts in the lab, change input sliders, and ask voice or text questions about the page.',
  },
  {
    n: '04',
    title: 'Check answers with quick quizzes',
    desc: 'Practice multiple-choice questions generated directly from the textbook page you are studying.',
  },
];

const FAQS: { id: string; q: string; a: string }[] = [
  {
    id: '01',
    q: 'Which engineering branches and textbooks are included?',
    a: 'Unfold provides 12 complete openly licensed (CC BY / CC BY-SA) textbooks across CSE, IT, Mechanical, Electrical, ECE, Civil, and Chemical Engineering starting from Chapter 1.',
  },
  {
    id: '02',
    q: 'Can I scan my own printed textbook or handwritten notes?',
    a: 'Yes. Click Scan physical page to open your phone camera or Upload photo from your computer. Unfold reads the diagram, animates it, and lets you ask questions about that page.',
  },
  {
    id: '03',
    q: 'How does the live AI voice tutor work while studying?',
    a: 'Inside any lesson, tap Ask to speak naturally at 24 kHz low-latency audio. The tutor explains the exact concept on the page and highlights or steps through the diagram in real time.',
  },
  {
    id: '04',
    q: 'Is Unfold free, and does it support accessibility modes?',
    a: 'Yes, completely free. Unfold also includes OpenDyslexic font switching, a focus reading ruler, word-by-word captions, reduced motion, and 4 color-blindness modes calibrated in OKLab.',
  },
];

export function HomeView({ onScan, onPhoto }: Props) {
  const [catalog, setCatalog] = useState<Catalog | undefined>(peekCatalog);
  const [openFaq, setOpenFaq] = useState<string>('01');
  const [qr, setQr] = useState(false);
  const [heroRtt, setHeroRtt] = useState(60);
  const rootRef = useRef<HTMLElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const html = document.documentElement;
    html.dataset.homeDoc = '';
    return () => { delete html.dataset.homeDoc; window.scrollTo(0, 0); };
  }, []);

  useEffect(() => { if (!catalog) getCatalog().then(setCatalog, () => {}); }, [catalog]);

  const scan = () => { if (PHONE) onScan(); else setQr(true); };
  const books = catalog?.books ?? [];
  const countOf = (id: string) => books.filter((b) => inDepartment(b, id)).length;
  const packetDurSec = Math.max(1.2, heroRtt / 22);

  return (
    <main ref={rootRef} className="hm home uf-page" id="top" tabIndex={-1}>
      <a className="skip-link" href="#streams">Skip to departments</a>
      <HomeHeader onScan={scan} />

      {/* CLEAR DIRECT HERO */}
      <section className="uf-hero" aria-labelledby="hero-heading">
        <div className="uf-wrap uf-hero-grid">
          <div className="uf-hero-copy">
            <h1 id="hero-heading" className="uf-h1">
              Understand engineering books{' '}
              <span className="uf-serif">better with AI.</span>
            </h1>

            <p className="uf-lede">
              Unfold gives engineering students complete textbooks from Chapter 1, interactive diagram simulations with adjustable inputs, 3D models, voice Q&amp;A, and quick quizzes.
            </p>

            <div className="uf-hero-actions">
              <Link to="/books" className="primary big">
                <span>Browse Textbooks</span>
                <Icon name="next" size={18} />
              </Link>
            </div>
            <div className="uf-hero-secondary">
              <button type="button" className="uf-quiet-link" onClick={scan}>
                <Icon name="camera" size={15} />
                <span>Scan physical page</span>
              </button>
              <span aria-hidden="true">·</span>
              <button type="button" className="uf-quiet-link" onClick={() => fileRef.current?.click()}>
                <Icon name="upload" size={15} />
                <span>Upload photo</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                tabIndex={-1}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); e.target.value = ''; }}
              />
            </div>
          </div>

          {/* RIGHT INTERACTIVE CS SIMULATION — BORDERLESS ON CANVAS */}
          <div className="uf-hero-sim" aria-label="Interactive Computer Networks TCP handshake diagram">
            <svg className="uf-sim-svg" viewBox="0 0 380 218" role="img" aria-label="Animated TCP three-way handshake between Client and Server">
              {/* Lifelines */}
              <line x1="68" y1="42" x2="68" y2="196" className="uf-cs-lifeline" />
              <line x1="312" y1="42" x2="312" y2="196" className="uf-cs-lifeline" />

              {/* Endpoints */}
              <g transform="translate(68, 22)">
                <rect x="-46" y="-16" width="92" height="32" rx="16" className="uf-cs-node is-client" />
                <text x="0" y="5" textAnchor="middle" className="uf-cs-node-txt">Client</text>
              </g>
              <g transform="translate(312, 22)">
                <rect x="-46" y="-16" width="92" height="32" rx="16" className="uf-cs-node is-server" />
                <text x="0" y="5" textAnchor="middle" className="uf-cs-node-txt">Server</text>
              </g>

              {/* Step 1: SYN */}
              <line x1="74" y1="68" x2="306" y2="90" className="uf-cs-arrow" />
              <polygon points="306,90 296,84 297,94" className="uf-cs-head is-syn" />
              <rect x="136" y="57" width="108" height="20" rx="10" className="uf-cs-tag is-syn" />
              <text x="190" y="71" textAnchor="middle" className="uf-cs-tag-txt">1. SYN (seq=100)</text>
              <circle r="5.5" className="uf-cs-dot is-syn">
                <animateMotion dur={`${packetDurSec.toFixed(2)}s`} repeatCount="indefinite" path="M 74 68 L 306 90" />
              </circle>

              {/* Step 2: SYN-ACK */}
              <line x1="306" y1="114" x2="74" y2="136" className="uf-cs-arrow" />
              <polygon points="74,136 84,130 83,140" className="uf-cs-head is-synack" />
              <rect x="122" y="103" width="136" height="20" rx="10" className="uf-cs-tag is-synack" />
              <text x="190" y="117" textAnchor="middle" className="uf-cs-tag-txt">2. SYN-ACK (ack=101)</text>
              <circle r="5.5" className="uf-cs-dot is-synack">
                <animateMotion dur={`${packetDurSec.toFixed(2)}s`} begin={`-${(packetDurSec * 0.35).toFixed(2)}s`} repeatCount="indefinite" path="M 306 114 L 74 136" />
              </circle>

              {/* Step 3: ACK */}
              <line x1="74" y1="160" x2="306" y2="182" className="uf-cs-arrow" />
              <polygon points="306,182 296,176 297,186" className="uf-cs-head is-ack" />
              <rect x="136" y="149" width="108" height="20" rx="10" className="uf-cs-tag is-ack" />
              <text x="190" y="163" textAnchor="middle" className="uf-cs-tag-txt">3. ACK (ack=201)</text>
              <circle r="5.5" className="uf-cs-dot is-ack">
                <animateMotion dur={`${packetDurSec.toFixed(2)}s`} begin={`-${(packetDurSec * 0.7).toFixed(2)}s`} repeatCount="indefinite" path="M 74 160 L 306 182" />
              </circle>

              {/* Established badge */}
              <g transform="translate(190, 202)">
                <rect x="-82" y="-12" width="164" height="24" rx="12" ry="12" className="uf-svg-pill" />
                <text x="0" y="4" textAnchor="middle" className="uf-svg-pill-txt">ESTABLISHED · 1.5× RTT</text>
              </g>
            </svg>

            <div className="uf-sim-controls">
              <label htmlFor="hero-rtt" className="uf-sim-slider-lbl">
                <span>Network Latency (RTT)</span>
                <b>{heroRtt} ms</b>
              </label>
              <input
                id="hero-rtt"
                type="range"
                min={20}
                max={120}
                step={10}
                value={heroRtt}
                onChange={(e) => setHeroRtt(Number(e.target.value))}
              />
            </div>
          </div>
        </div>
      </section>

      {/* SIMPLE 4-STEP GUIDE + 7 DEPARTMENTS */}
      <section id="streams" className="uf-section">
        <div className="uf-wrap uf-split-grid">
          <div className="uf-steps-col">
            <div className="uf-sec-head">
              <span className="uf-sec-kicker">WHAT UNFOLD DOES</span>
              <h2>Four steps from reading to mastery.</h2>
            </div>
            <ol className="uf-step-list">
              {STEPS.map((st) => (
                <li key={st.n} className="uf-step-card">
                  <span className="uf-step-n">{st.n}</span>
                  <div>
                    <h3>{st.title}</h3>
                    <p>{st.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="uf-branches-col">
            <div className="uf-sec-head">
              <span className="uf-sec-kicker">ENGINEERING DEPARTMENTS</span>
              <h2>Choose your branch to start reading.</h2>
            </div>
            <div className="uf-branch-grid">
              {DEPARTMENTS.map((d) => {
                const count = countOf(d.id);
                return (
                  <Link key={d.id} to={`/books?dept=${encodeURIComponent(d.id)}`} className="uf-branch-card">
                    <div className="uf-branch-top">
                      <span className="uf-branch-code">{d.short}</span>
                      <span className="uf-branch-count">{count ? `${count} books` : 'Browse'}</span>
                    </div>
                    <h3>{d.label}</h3>
                    <p>{DEPT_TOPICS[d.id] ?? 'Full engineering textbooks starting at Chapter 1.'}</p>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* SHORT FAQ */}
      <section id="faq" className="uf-section uf-faq-sec">
        <div className="uf-wrap uf-faq-wrap">
          <div className="uf-sec-head is-narrow">
            <span className="uf-sec-kicker">HELP &amp; FAQ</span>
            <h2>Quick answers about Unfold.</h2>
            <p className="uf-faq-hint">Explore interactive 3D hardware models directly in the lab. <Link to="/diagrams" className="link">Open 3D Models →</Link></p>
          </div>

          <div className="uf-faq-list">
            {FAQS.map((item) => {
              const isOpen = openFaq === item.id;
              return (
                <div key={item.id} className={`uf-faq-item ${isOpen ? 'is-open' : ''}`}>
                  <button type="button" className="uf-faq-q" aria-expanded={isOpen} onClick={() => setOpenFaq(isOpen ? '' : item.id)}>
                    <span className="uf-faq-n">{item.id}</span>
                    <span className="uf-faq-t">{item.q}</span>
                    <span className="uf-faq-icon" aria-hidden="true">{isOpen ? '−' : '+'}</span>
                  </button>
                  {isOpen && <div className="uf-faq-a">{item.a}</div>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <SiteFooter />
      <QrModal open={qr} url={`${location.origin}/scan`} onClose={() => setQr(false)} onContinue={() => { setQr(false); onScan(); }} />
    </main>
  );
}
