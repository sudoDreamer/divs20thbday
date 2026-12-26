import type { Category } from '../../lib/types';

export type MediaKind = 'videos' | 'photos' | 'artwork';
export type AdminFile = { name: string; size: number; url: string };
export type AdminPerson = {
  id: string;
  contributorName: string;
  movieTitle: string;
  relationship: string;
  synopsis: string;
  tags: Category[];
  aliases: string[];
  photoDurationSeconds: number;
  displayOrder: number;
  status: 'pending' | 'ready' | 'error';
  needsPreparation: boolean;
  files: Record<MediaKind, AdminFile[]>;
};
export type AdminJob = {
  id: string;
  personId: string | null;
  status: 'running' | 'completed' | 'failed';
  startedAt: number;
  finishedAt?: number;
  log: string[];
  error?: string;
  deployment?: AdminDeployment;
};
export type AdminDeployment = { url: string; at: string };
export type AdminHosting = {
  configured: boolean;
  message: string;
  lastDeployment?: AdminDeployment;
};
export type AdminBootstrap = {
  enabled: true;
  token: string;
  people: AdminPerson[];
  job: AdminJob | null;
  hosting?: AdminHosting;
};
export type PersonDraft = {
  contributorName: string;
  movieTitle: string;
  relationship: string;
  synopsis: string;
  tags: Category[];
  aliases: string;
  photoDurationSeconds: number;
};

export function draftFrom(person: AdminPerson): PersonDraft {
  return {
    contributorName: person.contributorName || '',
    movieTitle: person.movieTitle || '',
    relationship: person.relationship || '',
    synopsis: person.synopsis || '',
    tags: person.tags || [],
    aliases: (person.aliases || []).join(', '),
    photoDurationSeconds: person.photoDurationSeconds || 5,
  };
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export async function adminRequest<T>(
  path = '',
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const response = await fetch(`/api/admin${path}`, {
    ...options,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { 'X-Admin-Token': token } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw new Error(data?.error || 'The local server is unavailable. Please try again.');
  return data as T;
}

export function uploadFile(
  personId: string,
  kind: MediaKind,
  file: File,
  token: string,
  onProgress: (bytes: number) => void,
  onRequest: (request: XMLHttpRequest) => void,
): Promise<{ file: AdminFile; person: AdminPerson }> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    onRequest(request);
    request.open(
      'POST',
      `/api/admin/people/${encodeURIComponent(personId)}/files?kind=${kind}&name=${encodeURIComponent(file.name)}`,
    );
    request.setRequestHeader('X-Admin-Token', token);
    request.setRequestHeader('Content-Type', 'application/octet-stream');
    request.responseType = 'json';
    request.upload.onprogress = (event) => onProgress(event.loaded);
    request.onload = () => {
      const data = request.response;
      if (request.status >= 200 && request.status < 300 && data?.file) resolve(data);
      else reject(new Error(data?.error || `Couldn’t upload ${file.name}. Please try again.`));
    };
    request.onerror = () =>
      reject(new Error('The upload connection was interrupted. Completed uploads are saved.'));
    request.onabort = () => reject(new Error('Upload canceled. Completed uploads are saved.'));
    request.send(file);
  });
}
