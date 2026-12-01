import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import LandingMap from './LandingMap';
import HeroMapCard from './HeroMapCard';
import PoweredByFooter from '../../components/common/PoweredByFooter';
import { subscribeToDevices } from '../../lib/firebase';
import type { Device } from '../../services/api';
import './LandingPage.css';
import './landing-v2.css';

/* ─── Content ──────────────────────────────────────────────────────────────── */

const navItems: Array<[string, string]> = [
  ['Platform', '#platform'],
  ['Device', '#device'],
  ['Live map', '#live-map'],
  ['Use cases', '#use-cases'],
  ['How it works', '#how-it-works'],
  ['FAQ', '#faq'],
];

type IconName =
  | 'arrow' | 'menu' | 'close' | 'check' | 'shield' | 'satellite' | 'battery' | 'heart'
  | 'phone' | 'scale' | 'map' | 'bell' | 'route' | 'lock' | 'cpu' | 'plus' | 'login';

const capabilities: Array<{ icon: IconName; title: string; text: string; tag: string }> = [
  { icon: 'shield', title: 'Dual-circuit anti-tamper', text: 'Conductive and optical continuity loop in the strap. Cutting or unfastening it raises an alarm in under 2 seconds.', tag: 'Hardware' },
  { icon: 'satellite', title: 'Hybrid positioning', text: 'Prioritised fallback across GPS, BeiDou, Wi-Fi BSSID and 4G cell positioning, indoors and out.', tag: '±3.5 m accuracy' },
  { icon: 'battery', title: 'Charge without removal', text: '830 mAh internal cell plus a 1,200 mAh snap-on power bank, so custody is never broken to recharge.', tag: '96 h standby' },
  { icon: 'heart', title: 'Continuous vitals', text: 'Heart rate, body temperature, SpO₂, fall detection and sleep analysis, streamed with every check-in.', tag: 'Biometrics' },
  { icon: 'phone', title: 'Two-way voice', text: 'Up to 15 whitelisted numbers, silent ambient monitoring and text messaging straight to the wrist.', tag: '4G LTE' },
  { icon: 'scale', title: 'Court-ready evidence', text: 'Tamper-evident trajectory reports with timestamps, audit trails and PDF / CSV exports.', tag: 'Compliance' },
];

const platformFeatures: Array<{ icon: IconName; title: string; text: string }> = [
  { icon: 'map', title: 'Live monitoring', text: 'Every band on one map with verified fixes, movement trails and last-known positions.' },
  { icon: 'route', title: 'Geofences & approved routes', text: 'Inclusion and exclusion zones, planned journeys and automatic route-deviation detection.' },
  { icon: 'bell', title: 'Real-time alerts', text: 'Tamper, zone breach, deviation, stop and low-battery alerts with sound and desktop notifications.' },
];

const useCases = [
  { badge: 'Corrections', title: 'Parole & probation', text: 'A cost-effective alternative to custody that enforces curfews, zones and work corridors.', points: ['Inclusion perimeter enforcement', 'Automatic violation logs', 'Two-way officer check-ins'] },
  { badge: 'Law enforcement', title: 'Pre-trial bail & house arrest', text: 'Reduces flight risk and protects victims with stay-away exclusion zones.', points: ['On-demand location polling', 'Breach alarms in under 2 s', 'Tamper-evident locking clasp'] },
  { badge: 'Healthcare', title: 'Dementia & memory care', text: 'A non-removable band for residents at risk of wandering, with gentle on-wrist charging.', points: ['Snap-on charging, no removal', 'Fall and temperature alerts', 'Exit alerts to nursing stations'] },
  { badge: 'Secure transport', title: 'Hospital & court escorts', text: 'Supervision for high-risk transfers, treatment visits and courtroom appearances.', points: ['Cut-strap siren and dispatch', 'Multi-carrier 4G coverage', 'Encrypted CAD webhooks'] },
];

const steps: Array<[string, string, string]> = [
  ['01', 'Fit & lock', 'The band is fitted and sealed with tamper-evident screws and a conductive clasp.'],
  ['02', 'Locate', 'It acquires a fix from GPS, BeiDou, Wi-Fi or 4G cell towers, whichever is best.'],
  ['03', 'Stream', 'Telemetry streams to the cloud gateway over an encrypted connection.'],
  ['04', 'Evaluate', 'The platform checks every fix against geofences, routes and tamper rules.'],
  ['05', 'Act', 'Officers see live alerts, dispatch teams or export court-ready reports.'],
];

const specs: Array<[string, string]> = [
  ['Battery', '830 mAh internal + 1,200 mAh snap-on power bank'],
  ['Positioning', 'GPS · BeiDou · GLONASS · Wi-Fi BSSID · 4G LTE cell'],
  ['Tamper detection', 'Dual micro-screws + conductive & optical strap loop'],
  ['Communication', 'Speaker / mic, 10–15 whitelist numbers, SMS'],
  ['Display', '1.4" colour touch screen'],
  ['Protection', 'IP68 submersible'],
];

const faqs: Array<[string, string]> = [
  ['How does the band prevent removal?', 'The strap carries conductive and optical continuity loops and is locked with tamper-evident screws. Cutting or unfastening it sends an alert to dispatch in under 2 seconds.'],
  ['How is it charged without taking it off?', 'A 1,200 mAh power bank snaps onto the band on the wrist. The wearer can move and sleep normally while it charges, so custody is never broken.'],
  ['What happens indoors where GPS is weak?', 'The band falls back to Wi-Fi BSSID positioning (up to 5 nearby access points) and 4G multi-cell positioning, so it keeps locating inside buildings, malls and tunnels.'],
  ['Are tracking records admissible in court?', 'The platform produces evidence reports with unaltered timestamps, location breadcrumbs, officer audit trails and digital fingerprints, exportable as PDF or CSV.'],
];

/* ─── Small building blocks ────────────────────────────────────────────────── */

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
    menu: <path d="M4 7h16M4 12h16M4 17h16" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    check: <path d="m5 12 4 4L19 6" />,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></>,
    satellite: <><path d="m13 7 4-4 4 4-4 4" /><path d="m7 13-4 4 4 4 4-4" /><path d="m9 9 6 6" /><path d="M14 4 4 14" /><path d="M20 10 10 20" /></>,
    battery: <><rect x="2" y="7" width="17" height="10" rx="2" /><path d="M22 11v2" /><path d="M6 11v2M9 11v2M12 11v2" /></>,
    heart: <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z" />,
    phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z" />,
    scale: <><path d="M12 3v18" /><path d="M5 21h14" /><path d="m5 7 7-2 7 2" /><path d="M2 14 5 7l3 7a3 3 0 0 1-6 0Z" /><path d="m16 14 3-7 3 7a3 3 0 0 1-6 0Z" /></>,
    map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z" /><path d="M9 3v15M15 6v15" /></>,
    bell: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></>,
    route: <><circle cx="6" cy="19" r="3" /><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" /><circle cx="18" cy="5" r="3" /></>,
    lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
    cpu: <><rect x="5" y="5" width="14" height="14" rx="2" /><rect x="9" y="9" width="6" height="6" /><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    login: <><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><path d="m10 17 5-5-5-5" /><path d="M15 12H3" /></>,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

function Brand({ onDark = false }: { onDark?: boolean }) {
  return (
    <a className={`lp-brand${onDark ? ' is-dark' : ''}`} href="#home" aria-label="TrackGuard 360 home">
      <img src="/trackguard360-mark.svg" alt="" />
      <span>
        <b>TrackGuard<em>360</em></b>
        <small>GPS &amp; Monitoring</small>
      </span>
    </a>
  );
}

function SectionHead({ eyebrow, title, text, center = false }: { eyebrow: string; title: ReactNode; text?: string; center?: boolean }) {
  return (
    <div className={`lp-section-head${center ? ' is-center' : ''}`}>
      <span className="lp-eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
    </div>
  );
}

/* ─── Page ─────────────────────────────────────────────────────────────────── */

function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [firstDevice, setFirstDevice] = useState<Device | null>(null);
  const [fleetCounts, setFleetCounts] = useState({ total: 0, online: 0 });

  useEffect(() => {
    const unsubscribe = subscribeToDevices(
      (deviceList) => {
        const onlineCount = deviceList.filter(
          d => d.status === 'active' || d.status === 'online' || (d as Device & { connection_status?: string }).connection_status === 'online'
        ).length;
        setFleetCounts({ total: deviceList.length, online: onlineCount });
        const located = deviceList.filter(d => d.last_latitude != null && d.last_longitude != null);
        setFirstDevice(located[0] ?? deviceList[0] ?? null);
      },
      () => {
        // Fallback to the REST API if the Firestore listener cannot connect.
        fetch('/api/v1/devices')
          .then(res => res.json())
          .then(data => {
            const list: Array<Device & { connection_status?: string }> = Array.isArray(data) ? data : (data.value || []);
            const onlineCount = list.filter(x => x.connection_status === 'online' || x.status === 'active').length;
            setFleetCounts({ total: list.length, online: onlineCount });
            if (list.length > 0) setFirstDevice(list[0]);
          })
          .catch(() => {});
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const deviceExtras = firstDevice as (Device & { wearer_name?: string; heart_rate_bpm?: number; steps?: number }) | null;

  return (
    <div className="landing-page lp">
      <a className="lp-skip" href="#main">Skip to content</a>

      {/* ── Header ── */}
      <header className={`lp-header${scrolled ? ' is-scrolled' : ''}`}>
        <div className="lp-container lp-header-inner">
          <Brand />

          <nav className={`lp-nav${menuOpen ? ' is-open' : ''}`} aria-label="Main navigation">
            {navItems.map(([label, href]) => (
              <a key={label} href={href} onClick={() => setMenuOpen(false)}>{label}</a>
            ))}
            <div className="lp-nav-actions">
              <Link className="lp-btn lp-btn--primary" to="/admin/login" onClick={() => setMenuOpen(false)}>
                <Icon name="login" size={16} /> Officer login
              </Link>
            </div>
          </nav>

          <button
            className="lp-menu-btn"
            type="button"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(open => !open)}
          >
            <Icon name={menuOpen ? 'close' : 'menu'} size={22} />
          </button>
        </div>
      </header>

      <main id="main">
        {/* ── Hero ── */}
        <section className="lp-hero" id="home">
          <div className="lp-hero-bg" aria-hidden="true" />
          <div className="lp-container lp-hero-grid">
            <div className="lp-hero-copy">
              <span className="lp-pill">
                <span className="lp-pill-dot" /> 4G LTE electronic custody monitoring
              </span>
              <h1>
                Continuous custody.
                <span>Zero tampering.</span>
              </h1>
              <p className="lp-hero-lead">
                TrackGuard 360 combines a non-removable 4G GPS band with a real-time supervision
                platform, giving agencies live location, tamper alerts and court-ready evidence
                in one place.
              </p>
              <div className="lp-hero-ctas">
                <Link className="lp-btn lp-btn--primary lp-btn--lg" to="/admin/login">
                  Open officer portal <Icon name="arrow" size={18} />
                </Link>
                <a className="lp-btn lp-btn--outline-light lp-btn--lg" href="#how-it-works">
                  See how it works
                </a>
              </div>
              <ul className="lp-hero-proof">
                <li><Icon name="check" size={16} /> Tamper alerts in &lt; 2 s</li>
                <li><Icon name="check" size={16} /> IP68 waterproof</li>
                <li><Icon name="check" size={16} /> Court-ready reports</li>
              </ul>
            </div>

            <div className="lp-hero-visual">
              <HeroMapCard
                lat={firstDevice?.last_latitude ?? null}
                lon={firstDevice?.last_longitude ?? null}
                wearer={firstDevice?.device_name || deviceExtras?.wearer_name || null}
                caseNumber={null}
                deviceId={firstDevice?.imei || firstDevice?.serial_number || null}
                battery={firstDevice?.battery_pct ?? null}
                heartRate={deviceExtras?.heart_rate_bpm ?? firstDevice?.heart_rate ?? null}
                steps={deviceExtras?.steps ?? firstDevice?.step_counter ?? null}
                isOnline={firstDevice ? (firstDevice.status === 'active' || firstDevice.status === 'online') : false}
              />
            </div>
          </div>

          {/* Stats band */}
          <div className="lp-container">
            <dl className="lp-stats">
              <div>
                <dt>Supervised bands</dt>
                <dd>{fleetCounts.total > 0 ? fleetCounts.total.toLocaleString() : 'Live'}</dd>
              </div>
              <div>
                <dt>Tamper alert time</dt>
                <dd>&lt; 2 s</dd>
              </div>
              <div>
                <dt>Waterproof rating</dt>
                <dd>IP68</dd>
              </div>
              <div>
                <dt>Platform uptime</dt>
                <dd>99.99%</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* ── Sectors strip ── */}
        <section className="lp-sectors" aria-label="Sectors served">
          <div className="lp-container lp-sectors-inner">
            <span>Trusted across</span>
            <ul>
              <li>Corrections &amp; probation</li>
              <li>Law enforcement</li>
              <li>Courts &amp; pre-trial services</li>
              <li>Memory care</li>
              <li>Secure transport</li>
            </ul>
          </div>
        </section>

        {/* ── Platform ── */}
        <section className="lp-section" id="platform">
          <div className="lp-container">
            <SectionHead
              eyebrow="Platform"
              title={<>Everything officers need,<br />on one screen.</>}
              text="A supervision console built for control rooms: see every wearer, every zone and every alert as it happens."
            />
            <div className="lp-feature-row">
              {platformFeatures.map(feature => (
                <article key={feature.title} className="lp-feature">
                  <span className="lp-icon-tile"><Icon name={feature.icon} size={22} /></span>
                  <h3>{feature.title}</h3>
                  <p>{feature.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ── Capabilities ── */}
        <section className="lp-section lp-section--muted" id="capabilities">
          <div className="lp-container">
            <SectionHead
              eyebrow="Capabilities"
              title={<>Built to remove every<br />evasion route.</>}
              text="Hardware and software designed together to eliminate tampering, blind spots and downtime in high-risk supervision."
            />
            <div className="lp-card-grid">
              {capabilities.map(item => (
                <article key={item.title} className="lp-card">
                  <div className="lp-card-top">
                    <span className="lp-icon-tile"><Icon name={item.icon} size={22} /></span>
                    <span className="lp-tag">{item.tag}</span>
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ── Live map ── */}
        <section className="lp-section" id="live-map">
          <div className="lp-container">
            <SectionHead
              center
              eyebrow="Live map"
              title="Real-time GPS tracking you can trust."
              text="Verified fixes, last-known positions and movement trails on an interactive OpenStreetMap view."
            />
            <div className="lp-map-frame">
              <LandingMap />
            </div>
          </div>
        </section>

        {/* ── Device ── */}
        <section className="lp-section lp-section--dark" id="device">
          <div className="lp-container lp-device-grid">
            <div>
              <SectionHead
                eyebrow="Device"
                title={<>The C05 4G tamper-proof<br />tracking band.</>}
                text="Engineered for parole, court-ordered monitoring, memory care and secure transfers."
              />
              <dl className="lp-spec-list">
                {specs.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="lp-device-visual" aria-hidden="true">
              <div className="lp-watch">
                <div className="lp-watch-strap lp-watch-strap--top" />
                <div className="lp-watch-face">
                  <span className="lp-watch-time">09:41</span>
                  <span className="lp-watch-status"><Icon name="lock" size={12} /> Locked · 4G</span>
                  <span className="lp-watch-batt"><i style={{ width: '84%' }} /></span>
                </div>
                <div className="lp-watch-strap lp-watch-strap--bottom" />
              </div>
              <ul className="lp-callouts">
                <li><Icon name="cpu" size={16} /> 1.4" colour touch display</li>
                <li><Icon name="lock" size={16} /> Tamper-evident micro-screws</li>
                <li><Icon name="battery" size={16} /> Magnetic snap-on power bank</li>
                <li><Icon name="heart" size={16} /> PPG vitals &amp; skin-contact sensor</li>
              </ul>
            </div>
          </div>
        </section>

        {/* ── Use cases ── */}
        <section className="lp-section" id="use-cases">
          <div className="lp-container">
            <SectionHead
              eyebrow="Use cases"
              title={<>Purpose-built for<br />mission-critical supervision.</>}
              text="Deployed by correctional departments, courts, police and care networks."
            />
            <div className="lp-usecase-grid">
              {useCases.map(item => (
                <article key={item.title} className="lp-usecase">
                  <span className="lp-tag lp-tag--soft">{item.badge}</span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                  <ul>
                    {item.points.map(point => (
                      <li key={point}><Icon name="check" size={15} /> {point}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ── How it works ── */}
        <section className="lp-section lp-section--muted" id="how-it-works">
          <div className="lp-container">
            <SectionHead
              center
              eyebrow="How it works"
              title="From the wrist to a decision in seconds."
            />
            <ol className="lp-steps">
              {steps.map(([number, title, text]) => (
                <li key={number}>
                  <span className="lp-step-num">{number}</span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── Integration ── */}
        <section className="lp-section" id="integration">
          <div className="lp-container lp-split">
            <div>
              <SectionHead
                eyebrow="Integration"
                title={<>Connects to the systems<br />you already run.</>}
                text="REST APIs and webhooks link TrackGuard 360 with dispatch CAD, court databases and agency records."
              />
              <ul className="lp-check-list">
                <li><Icon name="check" size={16} /> Asynchronous REST API with secure TLS</li>
                <li><Icon name="check" size={16} /> Encrypted cellular ingestion gateway</li>
                <li><Icon name="check" size={16} /> Remote commands: polling, intervals, diagnostics, geofence sync</li>
                <li><Icon name="check" size={16} /> Real-time cloud sync for live dashboards</li>
              </ul>
            </div>
            <div className="lp-terminal" aria-label="Example telemetry stream">
              <div className="lp-terminal-bar">
                <span /><span /><span />
                <b>telemetry-stream</b>
              </div>
              <pre>
                <code>
                  <span className="t-muted">{'// live ingestion'}</span>{'\n'}
                  <span className="t-cyan">{'[TRK360*UNIT-084*PING]'}</span>{' → ACK\n'}
                  <span className="t-green">{'[TRK360*UNIT-084*LOCATION] SECURE · LOCKED'}</span>{'\n'}
                  {'> ingestion   '}<span className="t-green">ACTIVE (TLS)</span>{'\n'}
                  {'> vitals      '}<span className="t-green">72 BPM · 36.6 °C</span>{'\n'}
                  {'> cloud sync  '}<span className="t-cyan">OK</span>
                </code>
              </pre>
            </div>
          </div>
        </section>

        {/* ── FAQ ── */}
        <section className="lp-section lp-section--muted" id="faq">
          <div className="lp-container lp-faq-grid">
            <SectionHead
              eyebrow="FAQ"
              title="Questions from supervising agencies."
              text="Device deployment, charging, positioning and evidence."
            />
            <div className="lp-faq">
              {faqs.map(([question, answer], index) => (
                <details key={question} open={index === 0}>
                  <summary>
                    {question}
                    <span className="lp-faq-icon"><Icon name="plus" size={18} /></span>
                  </summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ── CTA ── */}
        <section className="lp-cta" id="contact">
          <div className="lp-container lp-cta-inner">
            <div>
              <h2>Ready to supervise with confidence?</h2>
              <p>Sign in to the officer portal, or talk to us about deploying TrackGuard 360 in your agency.</p>
            </div>
            <div className="lp-cta-actions">
              <Link className="lp-btn lp-btn--white lp-btn--lg" to="/admin/login">
                Officer login <Icon name="arrow" size={18} />
              </Link>
              <a className="lp-btn lp-btn--outline-light lp-btn--lg" href="#faq">Read the FAQ</a>
            </div>
          </div>
        </section>
      </main>

      {/* ── Footer ── */}
      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer-grid">
            <div className="lp-footer-brand">
              <Brand onDark />
              <p>Electronic custody monitoring and supervision, built around the TrackGuard 360 C05 4G tamper-proof band.</p>
            </div>
            <div>
              <b>Product</b>
              <a href="#platform">Platform</a>
              <a href="#capabilities">Capabilities</a>
              <a href="#device">Device</a>
              <a href="#live-map">Live map</a>
            </div>
            <div>
              <b>Solutions</b>
              <a href="#use-cases">Use cases</a>
              <a href="#how-it-works">How it works</a>
              <a href="#integration">Integration</a>
            </div>
            <div>
              <b>Support</b>
              <a href="#faq">FAQ</a>
              <Link to="/admin/login">Officer login</Link>
            </div>
          </div>
          <div className="lp-footer-bottom">
            <span>&copy; {new Date().getFullYear()} TrackGuard 360. All rights reserved.</span>
            <span>IP68 · AES-256 encrypted · Court-ready reporting</span>
          </div>
        </div>
        <PoweredByFooter />
      </footer>
    </div>
  );
}

export default LandingPage;
