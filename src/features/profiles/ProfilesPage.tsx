import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Code2, Pencil } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import type { ProfileId } from '../../lib/types';
import Brand from '../../components/Brand';
import Artwork from '../../components/Artwork';
import ProfileSettings from './ProfileSettings';

export default function ProfilesPage() {
  const { profiles, user, selectProfile } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [settings, setSettings] = useState(false);
  const [selected, setSelected] = useState<ProfileId | null>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    document.title = "Who's watching? · NETFLIX";
  }, []);
  useEffect(() => {
    if (!selected) return;
    const timer = window.setTimeout(
      () => {
        selectProfile(selected);
        const destination = params.get('next');
        navigate(
          destination?.startsWith('/') &&
            !destination.startsWith('//') &&
            !destination.startsWith('/profiles')
            ? destination
            : '/browse',
          { replace: true },
        );
      },
      reduced ? 0 : 250,
    );
    return () => clearTimeout(timer);
  }, [selected, selectProfile, navigate, params, reduced]);
  return (
    <div className="profiles-page">
      <div className="profile-brand">
        <Brand linked={false} />
      </div>
      <motion.main
        className="profile-picker"
        initial={{ opacity: 0 }}
        animate={{ opacity: selected ? 0 : 1 }}
        transition={{ duration: 0.25 }}
      >
        <h1>Who’s watching?</h1>
        <div className="profile-options">
          {profiles.map((profile, index) => {
            const prefs = user.profiles[profile.id].prefs;
            return (
              <motion.button
                key={profile.id}
                className="profile-choice"
                onClick={() => setSelected(profile.id)}
                initial={{ opacity: 0, y: reduced ? 0 : 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: reduced ? 0 : index * 0.08 }}
              >
                <span className="profile-avatar">
                  <Artwork
                    src={prefs.avatar || profile.avatar}
                    alt={`${profile.name} profile`}
                    eager
                  />
                </span>
                <span className="profile-name">{prefs.name || profile.name}</span>
              </motion.button>
            );
          })}
          {import.meta.env.MODE !== 'hosted' && (
            <button className="profile-choice developer-profile" onClick={() => navigate('/admin')}>
              <span className="profile-avatar developer-avatar">
                <Code2 size={48} strokeWidth={1.3} />
              </span>
              <span className="profile-name">Developer</span>
            </button>
          )}
        </div>
        <button className="manage-button" onClick={() => setSettings(true)}>
          <Pencil size={14} />
          Manage Profiles
        </button>
        <Link className="replay-intro" to="/?replay=1">
          Replay intro
        </Link>
      </motion.main>
      <AnimatePresence>
        {settings && <ProfileSettings open={settings} onOpenChange={setSettings} />}
      </AnimatePresence>
    </div>
  );
}
