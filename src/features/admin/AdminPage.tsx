import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Clock3,
  Code2,
  Film,
  Image,
  LoaderCircle,
  Play,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { claimMedia } from '../../lib/media';
import { adminRequest, draftFrom, formatBytes, uploadFile } from './api';
import type {
  AdminBootstrap,
  AdminFile,
  AdminJob,
  AdminPerson,
  MediaKind,
  PersonDraft,
} from './api';
import './admin.css';
import PublishPanel from './PublishPanel';

const accepting = {
  videos: '.mp4,.mov,.m4v,.webm,.mkv,.avi',
  photos: '.jpg,.jpeg,.png,.webp,.avif,.tif,.tiff,.heic,.heif',
  artwork: '.jpg,.jpeg,.png,.webp,.avif,.tif,.tiff,.heic,.heif',
};
const EMPTY_FILES = { videos: [], photos: [], artwork: [] };

function stateLabel(person: AdminPerson, running: boolean) {
  if (running) return 'Preparing';
  if (person.needsPreparation && person.files?.videos?.length) return 'Needs preparation';
  if (person.status === 'ready') return 'Ready';
  if (person.status === 'error') return 'Check media';
  return 'No video yet';
}

function FileInventory({
  files,
  kind,
  disabled,
  onRemove,
}: {
  files: AdminFile[];
  kind: MediaKind;
  disabled: boolean;
  onRemove: (file: AdminFile) => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => setPreview(null), [files]);
  useEffect(() => {
    setPreviewError(false);
    const element = videoRef.current;
    return () => element?.pause();
  }, [preview]);
  if (!files.length)
    return (
      <div className="admin-file-empty">
        {kind === 'videos'
          ? 'No videos uploaded'
          : kind === 'photos'
            ? 'No photos uploaded'
            : 'No custom cover'}
      </div>
    );
  return (
    <div className={`admin-file-list admin-files-${kind}`}>
      {files.map((file, index) => (
        <div className="admin-file" key={file.name}>
          {kind === 'videos' ? (
            <button
              className="admin-file-play"
              aria-label={`Preview ${file.name}`}
              onClick={() => setPreview((value) => (value === file.url ? null : file.url))}
            >
              {preview === file.url ? <X size={17} /> : <Play size={17} fill="currentColor" />}
            </button>
          ) : (
            <a
              className="admin-file-thumb"
              href={file.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${file.name}`}
            >
              <img
                src={file.url}
                alt=""
                loading="lazy"
                onError={(event) => {
                  event.currentTarget.style.visibility = 'hidden';
                }}
              />
              <Image size={16} />
            </a>
          )}
          <span className="admin-file-copy">
            <strong>{file.name}</strong>
            <small>
              {kind !== 'artwork' && <span>{String(index + 1).padStart(2, '0')} · </span>}
              {formatBytes(file.size)}
            </small>
          </span>
          <button
            className="admin-file-remove"
            type="button"
            disabled={disabled}
            aria-label={`Remove ${file.name}`}
            onClick={() => onRemove(file)}
          >
            <Trash2 size={14} />
            <span>Remove</span>
          </button>
          {kind === 'videos' && preview === file.url && !previewError && (
            <video
              ref={videoRef}
              className="admin-video-preview"
              src={file.url}
              controls
              playsInline
              preload="metadata"
              onPlay={(event) => claimMedia(event.currentTarget)}
              onError={() => setPreviewError(true)}
            />
          )}
          {kind === 'videos' && preview === file.url && previewError && (
            <p className="admin-preview-unavailable" role="status">
              This original format cannot be previewed here. Prepare the movie to watch it.
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

export default function AdminPage() {
  const { site, refreshCatalog } = useApp();
  const [data, setData] = useState<AdminBootstrap | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState('person-01');
  const [drafts, setDrafts] = useState<Record<string, PersonDraft>>({});
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [publishError, setPublishError] = useState('');
  const [startingPublish, setStartingPublish] = useState(false);
  const [upload, setUpload] = useState<{
    kind: MediaKind;
    current: number;
    total: number;
    percent: number;
    filename: string;
  } | null>(null);
  const requestRef = useRef<XMLHttpRequest | null>(null);
  const mounted = useRef(true);
  const completedJob = useRef('');
  const dataRef = useRef(data);
  dataRef.current = data;

  const load = useCallback(async () => {
    const result = await adminRequest<AdminBootstrap>();
    if (!result.enabled || !result.token || !Array.isArray(result.people))
      throw new Error('The local admin service is unavailable.');
    if (mounted.current) {
      setData(result);
      setLoadError('');
    }
    return result;
  }, []);

  useEffect(() => {
    mounted.current = true;
    document.title = `Developer Studio · ${site.wordmark}`;
    load()
      .catch((reason) => {
        if (mounted.current)
          setLoadError(
            reason instanceof Error ? reason.message : 'Couldn’t connect to the local server.',
          );
      })
      .finally(() => {
        if (mounted.current) setLoading(false);
      });
    return () => {
      mounted.current = false;
      requestRef.current?.abort();
    };
  }, [load, site.wordmark]);

  const job = data?.job || null;
  const running = job?.status === 'running';
  useEffect(() => {
    if (!running) return;
    let stopped = false;
    const poll = async () => {
      try {
        const result = await adminRequest<{ job: AdminJob | null }>('/jobs/current');
        if (!stopped)
          setData((previous) => (previous ? { ...previous, job: result.job } : previous));
      } catch (reason) {
        if (!stopped)
          setError(
            reason instanceof Error ? reason.message : 'Couldn’t check Studio job progress.',
          );
      }
    };
    const timer = setInterval(() => void poll(), 1200);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [running, job?.id]);

  useEffect(() => {
    if (!job || job.status === 'running' || completedJob.current === job.id) return;
    completedJob.current = job.id;
    if (!job.personId) {
      void load().catch(() => {});
      return;
    }
    load()
      .then(() => refreshCatalog())
      .catch(() => {});
    if (job.status === 'completed') setNotice('Movie ready. It’s available in the library.');
    else setError(job.error || 'Preparation failed. Check the activity below and try again.');
  }, [job, load, refreshCatalog]);

  const person = data?.people.find((item) => item.id === selectedId);
  const draft = person ? drafts[person.id] || draftFrom(person) : null;
  const dirty = !!person && !!draft && JSON.stringify(draft) !== JSON.stringify(draftFrom(person));
  const disabled = saving || !!upload || running || startingPublish;
  const files = person?.files || EMPTY_FILES;
  const personPreparing = job?.personId === selectedId && running;
  const hasUnsavedChanges = data?.people.some(
    (item) =>
      drafts[item.id] && JSON.stringify(drafts[item.id]) !== JSON.stringify(draftFrom(item)),
  );
  const publishBlocked = !data?.hosting?.configured
    ? data?.hosting?.message || 'Vercel setup is unavailable. Restart the local server.'
    : hasUnsavedChanges
      ? 'Save your contributor edits before publishing.'
      : !data.people.some((item) => item.status === 'ready')
        ? 'Prepare at least one movie to publish the collection.'
        : '';

  async function publish() {
    if (!data || disabled || publishBlocked) return;
    setStartingPublish(true);
    setPublishError('');
    try {
      const { job } = await adminRequest<{ job: AdminJob }>(
        '/publish',
        {
          method: 'POST',
          body: JSON.stringify({ mode: 'production' }),
        },
        data.token,
      );
      setData((previous) => (previous ? { ...previous, job } : previous));
    } catch (reason) {
      setPublishError(reason instanceof Error ? reason.message : 'Publishing could not start.');
    } finally {
      setStartingPublish(false);
    }
  }
  const filteredPeople =
    data?.people.filter((item) =>
      `${item.contributorName} ${item.movieTitle} ${item.id}`
        .toLowerCase()
        .includes(filter.toLowerCase()),
    ) || [];
  const readyCount = data?.people.filter((item) => item.status === 'ready').length || 0;

  const patchDraft = (change: Partial<PersonDraft>) => {
    if (!person || !draft) return;
    setDrafts((previous) => ({ ...previous, [person.id]: { ...draft, ...change } }));
    setNotice('');
    setError('');
  };
  const updatePerson = (nextPerson: AdminPerson) =>
    setData((previous) =>
      previous
        ? {
            ...previous,
            people: previous.people.map((item) => (item.id === nextPerson.id ? nextPerson : item)),
          }
        : previous,
    );
  const choosePerson = (id: string) => {
    if (saving || upload) return;
    setSelectedId(id);
    setNotice('');
    setError('');
  };
  const save = async () => {
    if (!person || !draft || !dataRef.current) return null;
    if (!draft.contributorName.trim() || !draft.movieTitle.trim())
      throw new Error('Add a contributor name and movie title.');
    const payload = {
      ...draft,
      contributorName: draft.contributorName.trim(),
      movieTitle: draft.movieTitle.trim(),
      aliases: draft.aliases
        .split(',')
        .map((alias) => alias.trim())
        .filter(Boolean),
    };
    const result = await adminRequest<{ person: AdminPerson }>(
      `/people/${person.id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      dataRef.current.token,
    );
    updatePerson(result.person);
    setDrafts((previous) => {
      const next = { ...previous };
      delete next[person.id];
      return next;
    });
    await refreshCatalog();
    return result.person;
  };
  const onSave = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await save();
      setNotice('Changes saved.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Couldn’t save changes.');
    } finally {
      setSaving(false);
    }
  };
  const startPreparation = async () => {
    if (!person || !dataRef.current) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (dirty) await save();
      const result = await adminRequest<{ job: AdminJob }>(
        `/people/${person.id}/prepare`,
        { method: 'POST' },
        dataRef.current.token,
      );
      setData((previous) => (previous ? { ...previous, job: result.job } : previous));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Couldn’t start preparation.');
    } finally {
      setSaving(false);
    }
  };
  const onUpload = async (event: ChangeEvent<HTMLInputElement>, kind: MediaKind) => {
    const chosen = Array.from(event.target.files || []);
    event.target.value = '';
    if (!chosen.length || !person || !dataRef.current) return;
    setError('');
    setNotice('');
    const token = dataRef.current.token;
    const id = person.id;
    let completedBytes = 0;
    const totalBytes = chosen.reduce((total, file) => total + file.size, 0);
    try {
      for (const [index, file] of chosen.entries()) {
        setUpload({
          kind,
          current: index + 1,
          total: chosen.length,
          percent: Math.round((completedBytes / Math.max(1, totalBytes)) * 100),
          filename: file.name,
        });
        const result = await uploadFile(
          id,
          kind,
          file,
          token,
          (bytes) => {
            if (mounted.current)
              setUpload({
                kind,
                current: index + 1,
                total: chosen.length,
                percent: Math.min(
                  100,
                  Math.round(((completedBytes + bytes) / Math.max(1, totalBytes)) * 100),
                ),
                filename: file.name,
              });
          },
          (request) => {
            requestRef.current = request;
          },
        );
        updatePerson(result.person);
        completedBytes += file.size;
      }
      setNotice(
        `${chosen.length === 1 ? 'File uploaded.' : `${chosen.length} files uploaded.`} Prepare the movie to publish the new media.`,
      );
    } catch (reason) {
      if (mounted.current) setError(reason instanceof Error ? reason.message : 'Upload failed.');
    } finally {
      requestRef.current = null;
      if (mounted.current) {
        setUpload(null);
        await load().catch(() => {});
      }
    }
  };
  const removeFile = async (kind: MediaKind, file: AdminFile) => {
    if (
      !person ||
      !dataRef.current ||
      !window.confirm(
        `Remove ${file.name} from this movie? A copy of the original will be kept on this computer.`,
      )
    )
      return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await adminRequest<{ person: AdminPerson }>(
        `/people/${person.id}/files/${kind}/${encodeURIComponent(file.name)}`,
        { method: 'DELETE' },
        dataRef.current.token,
      );
      updatePerson(result.person);
      setNotice('File removed. Prepare the movie to update playback.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Couldn’t remove this file.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="admin-page">
      <header className="admin-header">
        <Link className="admin-brand" to="/profiles">
          {site.wordmark}
        </Link>
        <span className="admin-studio-label">
          <Code2 size={15} />
          Developer Studio
        </span>
        <div className="admin-header-links">
          <Link to="/profiles">
            <ArrowLeft size={15} />
            <span>Profiles</span>
          </Link>
          <Link to="/browse">
            View site
            <ArrowUpRight size={15} />
          </Link>
        </div>
      </header>
      {loading ? (
        <div className="admin-connection-state">
          <LoaderCircle className="admin-spin" size={30} />
          <p>Connecting to the local server…</p>
        </div>
      ) : loadError || !data ? (
        <div className="admin-connection-state">
          <Code2 size={38} strokeWidth={1.3} />
          <h1>Developer tools require the local server</h1>
          <p>This page saves uploads and edits to the computer running the site.</p>
          <p className="admin-connection-error">{loadError}</p>
          <button
            className="btn btn-primary"
            onClick={() => {
              setLoading(true);
              load()
                .catch((reason) =>
                  setLoadError(reason instanceof Error ? reason.message : 'Connection failed.'),
                )
                .finally(() => setLoading(false));
            }}
          >
            <RefreshCw size={16} />
            Try again
          </button>
          <Link className="text-button" to="/profiles">
            Back to profiles
          </Link>
        </div>
      ) : (
        <>
          <PublishPanel
            hosting={data.hosting}
            job={job?.personId === null ? job : null}
            canPublish={!disabled && !publishBlocked}
            blockedReason={publishBlocked}
            requestError={publishError}
            onPublish={() => void publish()}
          />
          <div className="admin-shell">
            <aside className="admin-sidebar">
              <div className="admin-sidebar-heading">
                <h2>Collection</h2>
                <span>
                  {readyCount}/{data.people.length} ready
                </span>
              </div>
              <div className="admin-person-search">
                <Search size={15} />
                <input
                  aria-label="Find a contributor"
                  placeholder="Find someone"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                />
              </div>
              <nav className="admin-person-list" aria-label="Contributors">
                {filteredPeople.map((item) => (
                  <button
                    type="button"
                    className={`admin-person-button${selectedId === item.id ? ' selected' : ''}`}
                    key={item.id}
                    data-person={item.id}
                    aria-label={item.contributorName}
                    aria-pressed={selectedId === item.id}
                    disabled={saving || !!upload}
                    onClick={() => choosePerson(item.id)}
                  >
                    <span className="admin-person-number">
                      {String(item.displayOrder).padStart(2, '0')}
                    </span>
                    <span className="admin-person-copy">
                      <strong>{item.contributorName}</strong>
                      <small>{item.movieTitle}</small>
                    </span>
                    <span
                      className={`admin-person-dot ${job?.personId === item.id && running ? 'processing' : item.status === 'ready' ? (item.needsPreparation ? 'changed' : 'ready') : 'pending'}`}
                    />
                    <ChevronRight size={13} />
                  </button>
                ))}
              </nav>
              {!filteredPeople.length && <p className="admin-no-results">No contributors found.</p>}
              <p className="admin-local-note">
                <span />
                Saved to this computer
              </p>
            </aside>
            <div className="admin-workspace">
              <div className="admin-mobile-person">
                <label htmlFor="admin-mobile-person-select">Contributor</label>
                <select
                  id="admin-mobile-person-select"
                  value={selectedId}
                  disabled={saving || !!upload}
                  onChange={(event) => choosePerson(event.target.value)}
                >
                  {data.people.map((item) => (
                    <option value={item.id} key={item.id}>
                      {String(item.displayOrder).padStart(2, '0')} · {item.contributorName}
                    </option>
                  ))}
                </select>
              </div>
              {person && draft && (
                <>
                  <div className="admin-workspace-heading">
                    <div>
                      <span className="admin-section-kicker">
                        ORIGINAL {String(person.displayOrder).padStart(2, '0')}
                      </span>
                      <h1>{person.contributorName}</h1>
                    </div>
                    <span
                      className={`admin-status ${personPreparing ? 'processing' : person.status === 'ready' && !person.needsPreparation ? 'ready' : ''}`}
                    >
                      {personPreparing ? (
                        <LoaderCircle size={13} className="admin-spin" />
                      ) : person.status === 'ready' && !person.needsPreparation ? (
                        <Check size={13} />
                      ) : (
                        <Clock3 size={13} />
                      )}
                      {stateLabel(person, personPreparing)}
                    </span>
                  </div>
                  {error && (
                    <div className="admin-message admin-error" role="alert">
                      <CircleAlert size={17} />
                      <span>{error}</span>
                      <button aria-label="Dismiss error" onClick={() => setError('')}>
                        <X size={15} />
                      </button>
                    </div>
                  )}
                  {notice && (
                    <div className="admin-message admin-success" role="status">
                      <CheckCircle2 size={17} />
                      <span>{notice}</span>
                      <button aria-label="Dismiss notification" onClick={() => setNotice('')}>
                        <X size={15} />
                      </button>
                    </div>
                  )}
                  {job?.personId && (
                    <section
                      className={`admin-job-panel job-${job.status}`}
                      aria-label="Movie preparation"
                    >
                      <div className="admin-job-heading">
                        {job.status === 'running' ? (
                          <LoaderCircle size={19} className="admin-spin" />
                        ) : job.status === 'completed' ? (
                          <CheckCircle2 size={19} />
                        ) : (
                          <CircleAlert size={19} />
                        )}
                        <div>
                          <h2>
                            {job.status === 'running'
                              ? `Preparing ${data.people.find((item) => item.id === job.personId)?.contributorName || 'movie'}`
                              : job.status === 'completed'
                                ? 'Movie ready'
                                : 'Preparation failed'}
                          </h2>
                          <p>
                            {job.status === 'running'
                              ? 'You can leave this page. Preparation continues while the local server is running.'
                              : job.status === 'completed'
                                ? 'The movie is available in all three profiles.'
                                : job.error ||
                                  'Your original files are preserved. Check the details and try again.'}
                          </p>
                        </div>
                        {job.status === 'completed' && (
                          <Link to={`/watch/${job.personId}`} className="admin-view-movie">
                            Watch
                            <ArrowUpRight size={15} />
                          </Link>
                        )}
                      </div>
                      {job.status === 'running' && (
                        <div className="admin-processing-bar">
                          <span />
                        </div>
                      )}
                      {job.log?.length > 0 && (
                        <details className="admin-job-log">
                          <summary>Preparation details</summary>
                          <pre>{job.log.slice(-12).join('\n')}</pre>
                        </details>
                      )}
                    </section>
                  )}
                  <form className="admin-details-panel" onSubmit={onSave}>
                    <div className="admin-panel-heading">
                      <h2>Title details</h2>
                      <span>{dirty ? 'Unsaved changes' : 'Saved'}</span>
                    </div>
                    <fieldset disabled={disabled}>
                      <div className="admin-form-grid">
                        <label>
                          Contributor name
                          <input
                            name="contributorName"
                            value={draft.contributorName}
                            maxLength={120}
                            required
                            onChange={(event) =>
                              patchDraft({ contributorName: event.target.value })
                            }
                          />
                        </label>
                        <label>
                          Movie title
                          <input
                            name="movieTitle"
                            value={draft.movieTitle}
                            maxLength={160}
                            required
                            onChange={(event) => patchDraft({ movieTitle: event.target.value })}
                          />
                        </label>
                        <label>
                          Relationship
                          <input
                            name="relationship"
                            value={draft.relationship}
                            maxLength={120}
                            placeholder="e.g. Cousin"
                            onChange={(event) => patchDraft({ relationship: event.target.value })}
                          />
                        </label>
                        <div className="admin-tag-field">
                          <span>Collection</span>
                          <div>
                            {(['family', 'friends'] as const).map((tag) => (
                              <label key={tag}>
                                <input
                                  type="checkbox"
                                  checked={draft.tags.includes(tag)}
                                  onChange={(event) =>
                                    patchDraft({
                                      tags: event.target.checked
                                        ? [...draft.tags, tag]
                                        : draft.tags.filter((item) => item !== tag),
                                    })
                                  }
                                />
                                {tag === 'family' ? 'Family' : 'Friends'}
                              </label>
                            ))}
                          </div>
                        </div>
                        <label className="admin-field-wide">
                          Synopsis
                          <textarea
                            aria-label="Synopsis"
                            name="synopsis"
                            value={draft.synopsis}
                            rows={3}
                            maxLength={2000}
                            onChange={(event) => patchDraft({ synopsis: event.target.value })}
                          />
                        </label>
                      </div>
                      <details className="admin-more-options">
                        <summary>More options</summary>
                        <div className="admin-form-grid">
                          <label>
                            Nicknames
                            <input
                              value={draft.aliases}
                              placeholder="Separate with commas"
                              maxLength={500}
                              onChange={(event) => patchDraft({ aliases: event.target.value })}
                            />
                          </label>
                          <label>
                            Photo duration (seconds)
                            <input
                              type="number"
                              min={1}
                              max={60}
                              value={draft.photoDurationSeconds}
                              onChange={(event) =>
                                patchDraft({ photoDurationSeconds: Number(event.target.value) })
                              }
                            />
                          </label>
                        </div>
                      </details>
                    </fieldset>
                    <div className="admin-form-footer">
                      <span>Name and title changes appear immediately.</span>
                      <button
                        className="btn btn-primary"
                        type="submit"
                        disabled={disabled || !dirty}
                      >
                        {saving ? (
                          <LoaderCircle size={15} className="admin-spin" />
                        ) : (
                          <Save size={15} />
                        )}
                        Save changes
                      </button>
                    </div>
                  </form>
                  <section className="admin-media-panel">
                    <div className="admin-panel-heading">
                      <div>
                        <h2>Videos & photos</h2>
                        <p>Upload in playback order. Videos play first, then photos.</p>
                      </div>
                    </div>
                    {upload && (
                      <div className="admin-upload-progress" role="status">
                        <div>
                          <span>
                            Uploading {upload.current} of {upload.total}
                          </span>
                          <strong>{upload.percent}%</strong>
                          <button
                            onClick={() => requestRef.current?.abort()}
                            aria-label="Cancel upload"
                          >
                            <X size={15} />
                          </button>
                        </div>
                        <div className="admin-upload-bar">
                          <span style={{ width: `${upload.percent}%` }} />
                        </div>
                        <p>{upload.filename}</p>
                      </div>
                    )}
                    {(['videos', 'photos', 'artwork'] as const).map((kind) => (
                      <div className="admin-media-section" key={`${person.id}-${kind}`}>
                        <div className="admin-media-heading">
                          <div>
                            {kind === 'videos' ? <Film size={19} /> : <Image size={19} />}
                            <h3>
                              {kind === 'videos'
                                ? 'Videos'
                                : kind === 'photos'
                                  ? 'Photos'
                                  : 'Cover image'}
                            </h3>
                            <span>{files[kind].length}</span>
                          </div>
                          <label className={`admin-upload-button${disabled ? ' disabled' : ''}`}>
                            <Upload size={14} />
                            {kind === 'videos'
                              ? 'Upload videos'
                              : kind === 'photos'
                                ? 'Upload photos'
                                : 'Upload cover'}
                            <input
                              type="file"
                              className="sr-only"
                              aria-label={
                                kind === 'videos'
                                  ? 'Upload videos'
                                  : kind === 'photos'
                                    ? 'Upload photos'
                                    : 'Upload cover'
                              }
                              accept={accepting[kind]}
                              multiple={kind !== 'artwork'}
                              disabled={disabled}
                              onChange={(event) => void onUpload(event, kind)}
                            />
                          </label>
                        </div>
                        <FileInventory
                          files={files[kind]}
                          kind={kind}
                          disabled={disabled}
                          onRemove={(file) => void removeFile(kind, file)}
                        />
                      </div>
                    ))}
                  </section>
                  <div className="admin-prepare-panel">
                    <div>
                      <h2>Publish this movie</h2>
                      <p>
                        {files.videos.length
                          ? 'Combines the clips and photos, creates the preview, and updates the library.'
                          : 'Upload at least one video to make this title playable.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn admin-prepare-button"
                      disabled={disabled || !files.videos.length}
                      onClick={() => void startPreparation()}
                    >
                      {personPreparing ? (
                        <LoaderCircle size={16} className="admin-spin" />
                      ) : (
                        <Play size={16} fill="currentColor" />
                      )}
                      {personPreparing ? 'Preparing…' : 'Prepare movie'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </main>
  );
}
