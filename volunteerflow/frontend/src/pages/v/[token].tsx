import Head from 'next/head';
import { GetServerSideProps } from 'next';

interface Badge {
  id: number;
  name: string;
  icon: string;
  description: string;
  earned_at: string;
}

interface PublicProfile {
  name: string;
  joinDate: string;
  totalHours: number;
  orgName: string;
  orgLogo: string | null;
  badges: Badge[];
}

interface Props {
  profile: PublicProfile | null;
  token: string;
}

export default function PublicVolunteerProfile({ profile }: Props) {
  if (!profile) {
    return (
      <>
        <Head>
          <title>Profile Not Found — VolunteerFlow</title>
        </Head>
        <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
          <div className="text-center">
            <div className="text-5xl mb-4">🔍</div>
            <h1 className="text-xl font-semibold text-neutral-800 mb-2">Profile not found</h1>
            <p className="text-neutral-500 text-sm">This volunteer profile link is no longer active.</p>
          </div>
        </div>
      </>
    );
  }

  const joinYear = new Date(profile.joinDate).getFullYear();
  const formattedHours = profile.totalHours % 1 === 0
    ? profile.totalHours.toString()
    : profile.totalHours.toFixed(1);

  const ogTitle = `${profile.name} — ${profile.orgName} Volunteer`;
  const ogDesc = `${profile.name} has volunteered ${formattedHours} hours with ${profile.orgName}. Check out their impact!`;
  const pageUrl = typeof window !== 'undefined' ? window.location.href : '';

  return (
    <>
      <Head>
        <title>{ogTitle}</title>
        <meta name="description" content={ogDesc} />
        <meta property="og:title" content={ogTitle} />
        <meta property="og:description" content={ogDesc} />
        <meta property="og:type" content="profile" />
        {profile.orgLogo && <meta property="og:image" content={profile.orgLogo} />}
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content={ogTitle} />
        <meta name="twitter:description" content={ogDesc} />
        {profile.orgLogo && <meta name="twitter:image" content={profile.orgLogo} />}
      </Head>

      <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          {/* Card */}
          <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
            {/* Header band */}
            <div className="h-2 bg-gradient-to-r from-emerald-400 to-teal-500" />

            <div className="p-8">
              {/* Org branding */}
              <div className="flex items-center gap-3 mb-6">
                {profile.orgLogo ? (
                  <img src={profile.orgLogo} alt={profile.orgName} className="h-8 w-auto object-contain" />
                ) : (
                  <div className="h-8 w-8 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-600 font-bold text-sm">
                    {profile.orgName.charAt(0)}
                  </div>
                )}
                <span className="text-sm font-medium text-neutral-600">{profile.orgName}</span>
              </div>

              {/* Volunteer name + avatar placeholder */}
              <div className="flex items-center gap-4 mb-6">
                <div className="h-14 w-14 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center text-white text-xl font-bold flex-shrink-0">
                  {profile.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h1 className="text-xl font-bold text-neutral-900">{profile.name}</h1>
                  <p className="text-sm text-neutral-500">Volunteer since {joinYear}</p>
                </div>
              </div>

              {/* Hours stat */}
              <div className="bg-emerald-50 rounded-xl p-4 mb-6 text-center">
                <div className="text-4xl font-extrabold text-emerald-600 tabular-nums">{formattedHours}</div>
                <div className="text-sm font-medium text-emerald-700 mt-0.5">hours volunteered</div>
              </div>

              {/* Badges */}
              {profile.badges.length > 0 && (
                <div className="mb-6">
                  <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wide mb-3">Badges earned</h2>
                  <div className="flex flex-wrap gap-2">
                    {profile.badges.map(badge => (
                      <div
                        key={badge.id}
                        title={badge.description}
                        className="flex items-center gap-1.5 bg-neutral-100 rounded-full px-3 py-1 text-sm text-neutral-700"
                      >
                        <span>{badge.icon}</span>
                        <span className="font-medium">{badge.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Social share buttons */}
              <div className="border-t border-neutral-100 pt-4">
                <p className="text-xs text-neutral-400 mb-3 text-center">Share this profile</p>
                <div className="flex gap-2 justify-center">
                  <a
                    href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`I've volunteered ${formattedHours} hours with ${profile.orgName}! 🌟`)}&url=${encodeURIComponent(pageUrl)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black text-white text-xs font-medium hover:bg-neutral-800 transition-colors"
                  >
                    <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.253 5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                    Share
                  </a>
                  <a
                    href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(pageUrl)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A66C2] text-white text-xs font-medium hover:bg-[#004182] transition-colors"
                  >
                    <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                    </svg>
                    Share
                  </a>
                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(pageUrl)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1877F2] text-white text-xs font-medium hover:bg-[#0C5AA9] transition-colors"
                  >
                    <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                    </svg>
                    Share
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Powered by footer */}
          <p className="text-center text-xs text-neutral-400 mt-4">
            Powered by{' '}
            <a href="https://volunteerflow.us" target="_blank" rel="noopener noreferrer" className="hover:text-neutral-600 transition-colors">
              VolunteerFlow
            </a>
          </p>
        </div>
      </div>
    </>
  );
}

export const getServerSideProps: GetServerSideProps = async (context) => {
  const { token } = context.params as { token: string };
  const { apiBase } = await import('@/lib/apiBase');
  const serverBase = apiBase.replace(/\/api$/, '');

  try {
    const res = await fetch(`${serverBase}/api/public/volunteer/${token}`);
    if (!res.ok) {
      return { props: { profile: null, token } };
    }
    const profile: PublicProfile = await res.json();
    return { props: { profile, token } };
  } catch {
    return { props: { profile: null, token } };
  }
};
