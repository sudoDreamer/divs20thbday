import { useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, X } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import type { ProfileId } from '../../lib/types';
import Artwork from '../../components/Artwork';

export default function ProfileSettings({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { profiles, user, updatePrefs } = useApp();
  const [editing, setEditing] = useState<ProfileId>(user.selectedProfile || 'divisha');
  const [saved, setSaved] = useState(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const profile = profiles.find((item) => item.id === editing)!;
  const prefs = user.profiles[editing].prefs;
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-backdrop" />
        <Dialog.Content
          className="settings-panel"
          onOpenAutoFocus={() => {
            returnFocus.current = document.activeElement as HTMLElement;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target =
              returnFocus.current?.isConnected && returnFocus.current.tagName !== 'BODY'
                ? returnFocus.current
                : document.querySelector<HTMLElement>('[aria-label="Open profile menu"]');
            target?.focus({ preventScroll: true });
          }}
        >
          <Dialog.Close className="icon-button dialog-close" aria-label="Close profile settings">
            <X />
          </Dialog.Close>
          <Dialog.Title>Manage profiles</Dialog.Title>
          <Dialog.Description>Edit profiles and playback preferences.</Dialog.Description>
          <div className="settings-tabs">
            {profiles.map((item) => (
              <button
                key={item.id}
                className={editing === item.id ? 'active' : ''}
                onClick={() => {
                  setEditing(item.id);
                  setSaved(false);
                }}
              >
                <Artwork src={user.profiles[item.id].prefs.avatar || item.avatar} alt="" />
                {user.profiles[item.id].prefs.name || item.name}
              </button>
            ))}
          </div>
          <label className="field-label" htmlFor="profile-name">
            Profile name
          </label>
          <input
            id="profile-name"
            className="text-input"
            value={prefs.name ?? profile.name}
            maxLength={30}
            onChange={(event) => {
              updatePrefs(editing, { name: event.target.value });
              setSaved(false);
            }}
          />
          <span className="field-label">Choose your avatar</span>
          <div className="avatar-options">
            {profiles.map((item) => (
              <button
                aria-label={`Use ${item.name} avatar`}
                aria-pressed={(prefs.avatar || profile.avatar) === item.avatar}
                key={item.id}
                onClick={() => updatePrefs(editing, { avatar: item.avatar })}
              >
                <Artwork src={item.avatar} alt="" />
                {(prefs.avatar || profile.avatar) === item.avatar && <Check size={16} />}
              </button>
            ))}
          </div>
          <label className="toggle-setting">
            <span>
              <strong>Autoplay previews</strong>
              <small>Play previews while browsing.</small>
            </span>
            <input
              type="checkbox"
              checked={prefs.previewAutoplay}
              onChange={(event) => updatePrefs(editing, { previewAutoplay: event.target.checked })}
            />
          </label>
          <label className="toggle-setting">
            <span>
              <strong>Autoplay next wish</strong>
              <small>Continue to the next title automatically.</small>
            </span>
            <input
              type="checkbox"
              checked={prefs.nextAutoplay}
              onChange={(event) => updatePrefs(editing, { nextAutoplay: event.target.checked })}
            />
          </label>
          <button
            className="btn btn-primary settings-save"
            onClick={() => {
              setSaved(true);
              onOpenChange(false);
            }}
          >
            Done
          </button>
          <span role="status" className="sr-only">
            {saved ? 'Preferences saved' : ''}
          </span>
          <p className="settings-note">Preferences are saved on this browser.</p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
