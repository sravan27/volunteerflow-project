import Link from 'next/link';
import Head from 'next/head';
import PublicNav from '@/components/PublicNav';
import PublicFooter from '@/components/PublicFooter';
import { ArrowRight } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <>
      <Head>
        <title>Page Not Found — VolunteerFlow</title>
      </Head>
      <style dangerouslySetInnerHTML={{ __html: `
        .not-found-page { font-family: var(--font-dm-sans), sans-serif; background: #060a14; min-height: 100vh; color: white; }
        .not-found-inner { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100vh; padding: 40px 24px; text-align: center; }
        .not-found-code {
          font-family: var(--font-playfair), serif;
          font-size: clamp(80px, 15vw, 140px); font-weight: 400;
          color: #10b981; line-height: 1; letter-spacing: -4px;
          margin-bottom: 24px;
        }
        .not-found-title {
          font-family: var(--font-playfair), serif;
          font-size: clamp(24px, 4vw, 36px); font-weight: 400;
          color: white; letter-spacing: -0.5px; margin-bottom: 14px;
        }
        .not-found-sub { font-size: 16px; color: rgba(255,255,255,0.5); max-width: 360px; line-height: 1.65; margin-bottom: 36px; }
        .not-found-btn {
          display: inline-flex; align-items: center; gap: 8px;
          background: #10b981; color: white; font-weight: 600; font-size: 15px;
          padding: 11px 26px; border-radius: 9999px; text-decoration: none;
          transition: background 0.2s, transform 0.2s;
        }
        .not-found-btn:hover { background: #059669; transform: translateY(-2px); }
      `}} />
      <div className="not-found-page">
        <PublicNav />
        <div className="not-found-inner">
          <div className="not-found-code">404</div>
          <h1 className="not-found-title">Page not found</h1>
          <p className="not-found-sub">The page you&apos;re looking for doesn&apos;t exist or has been moved.</p>
          <Link href="/" className="not-found-btn">
            Back to home <ArrowRight style={{ width: 16, height: 16 }} />
          </Link>
        </div>
        <PublicFooter />
      </div>
    </>
  );
}
