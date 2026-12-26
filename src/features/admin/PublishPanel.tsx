import { useState } from 'react';
import { ArrowUpRight, CloudUpload, Copy, LoaderCircle } from 'lucide-react';
import type { AdminHosting, AdminJob } from './api';

export default function PublishPanel({
  hosting,
  job,
  canPublish,
  blockedReason,
  requestError,
  onPublish,
}: {
  hosting: AdminHosting | undefined;
  job: AdminJob | null;
  canPublish: boolean;
  blockedReason: string;
  requestError: string;
  onPublish: () => void;
}) {
  const [copyState, setCopyState] = useState('');
  const publishing = job?.status === 'running';
  const deployment = job?.deployment || hosting?.lastDeployment;
  const error = requestError || (job?.status === 'failed' ? job.error || 'Publishing failed.' : '');
  const message = publishing
    ? 'Keep the local server running while the site updates.'
    : blockedReason || 'Anyone with the link can watch your published collection.';

  return (
    <section className="admin-publish-panel" aria-labelledby="admin-publish-heading">
      <div className="admin-publish-content">
        <div>
          <h2 id="admin-publish-heading">Birthday site on Vercel</h2>
          <p>{message}</p>
        </div>
        <button
          type="button"
          className="btn admin-publish-button"
          disabled={!canPublish}
          onClick={onPublish}
        >
          {publishing ? (
            <LoaderCircle size={16} className="admin-spin" />
          ) : (
            <CloudUpload size={16} />
          )}
          {publishing ? 'Publishing…' : 'Publish to Vercel'}
        </button>
        {publishing && <p role="status">Uploading prepared media and updating the live site…</p>}
        {error && (
          <p className="admin-publish-error" role="alert">
            {error}
          </p>
        )}
        {deployment && (
          <div className="admin-publish-links">
            <a href={deployment.url} target="_blank" rel="noreferrer">
              Open live site <ArrowUpRight size={14} />
            </a>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(deployment.url);
                  setCopyState('Link copied.');
                } catch {
                  setCopyState('Open the live site to copy its address.');
                }
              }}
            >
              <Copy size={14} /> Copy link
            </button>
            <span role="status">
              {copyState || (job?.status === 'completed' ? 'Site updated.' : '')}
            </span>
          </div>
        )}
      </div>
      {publishing && (
        <div className="admin-processing-bar" aria-hidden="true">
          <span />
        </div>
      )}
      {!!job?.log.length && (
        <details className="admin-job-log">
          <summary>Publishing details</summary>
          <pre>{job.log.slice(-12).join('\n')}</pre>
        </details>
      )}
    </section>
  );
}
