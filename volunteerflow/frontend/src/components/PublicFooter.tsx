import Image from 'next/image';

const footerStyles = `
  .pub-footer { background: #0f172a; font-family: var(--font-dm-sans), sans-serif; }
  .pub-footer-link { font-size: 14px; color: rgba(255,255,255,0.45); text-decoration: none; transition: color 0.15s; display: block; margin-bottom: 10px; }
  .pub-footer-link:hover { color: rgba(255,255,255,0.8); }
  .pub-footer-col-title { font-size: 12px; font-weight: 700; color: rgba(255,255,255,0.3); text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 16px; }
  .pub-container { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
  .pub-nav-logo { display: flex; align-items: center; text-decoration: none; }
  @media (max-width: 768px) {
    .pub-footer-grid { grid-template-columns: 1fr 1fr !important; }
  }
`;

export default function PublicFooter() {
  return (
    <footer className="pub-footer" style={{ padding: '56px 0 32px' }}>
      <style dangerouslySetInnerHTML={{ __html: footerStyles }} />
      <div className="pub-container">
        <div className="pub-footer-grid" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: 40, marginBottom: 40 }}>
          <div>
            <a href="/" className="pub-nav-logo" style={{ display: 'inline-flex', marginBottom: 16 }}>
              <Image src="/vf-logo-full.png" alt="VolunteerFlow" width={180} height={40} style={{ display: 'block', margin: 0, padding: 0 }} priority />
            </a>
            <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.4)', lineHeight: 1.7, maxWidth: 260 }}>
              The volunteer management platform built for organizations that want to make a bigger impact.
            </p>
          </div>
          <div>
            <div className="pub-footer-col-title">Product</div>
            <a href="/#features" className="pub-footer-link">Features</a>
            <a href="/pricing" className="pub-footer-link">Pricing</a>
          </div>
          <div>
            <div className="pub-footer-col-title">Company</div>
            <a href="/about" className="pub-footer-link">About</a>
            <a href="/careers" className="pub-footer-link">Careers</a>
            <a href="/contact" className="pub-footer-link">Contact</a>
          </div>
          <div>
            <div className="pub-footer-col-title">Legal</div>
            <a href="/privacy" className="pub-footer-link">Privacy Policy</a>
            <a href="/terms" className="pub-footer-link">Terms of Service</a>
            <a href="/acceptable-use" className="pub-footer-link">Acceptable Use</a>
            <a href="/cookies" className="pub-footer-link">Cookie Policy</a>
            <a href="/billing-policy" className="pub-footer-link">Billing &amp; Refunds</a>
            <a href="/dpa" className="pub-footer-link">Data Processing</a>
          </div>
        </div>
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 28, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.25)' }}>
            © {new Date().getFullYear()} VolunteerFlow. All rights reserved.
          </p>
          <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.25)' }}>
            Developed by PowerHouseTech LLC
          </p>
          <a href="/status" style={{ fontSize: 13, color: 'rgba(255,255,255,0.25)', textDecoration: 'none' }}>Status</a>
        </div>
      </div>
    </footer>
  );
}
