import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react';
import type { Movie } from '../../lib/types';
import './gallery.css';

export type GalleryPageProps = {
  person: Movie | undefined;
  mediaUrl: (path: string) => string;
  wordmark?: string;
  recipient?: string;
};

function photoFromQuery(raw: string | null, length: number) {
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const index = Number(raw);
  return Number.isSafeInteger(index) && index >= 0 && index < length ? index : null;
}

export default function GalleryPage({
  person,
  mediaUrl,
  wordmark = 'NETFLIX',
  recipient = 'Divisha',
}: GalleryPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const thumbnailRefs = useRef(new Map<number, HTMLButtonElement>());
  const photos = person?.photos || [];
  const selected = photoFromQuery(searchParams.get('photo'), photos.length);
  const lastSelected = useRef<number | null>(selected);
  if (selected !== null) lastSelected.current = selected;
  const photo = selected === null ? undefined : photos[selected];

  const selectPhoto = (index: number | null) => {
    const parameters = new URLSearchParams(searchParams);
    if (index === null) parameters.delete('photo');
    else parameters.set('photo', String(index));
    setSearchParams(parameters, { replace: true, preventScrollReset: true });
  };
  const move = (direction: number) => {
    if (selected !== null && photos.length > 0)
      selectPhoto((selected + direction + photos.length) % photos.length);
  };
  const markFailed = (src: string) => setFailedImages((current) => new Set(current).add(src));

  useEffect(() => {
    setFailedImages(new Set());
  }, [person?.id]);

  useEffect(() => {
    if (selected === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        move(-1);
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        move(1);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
    // Current query is the source of truth, including same-title navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, photos.length, searchParams]);

  return (
    <main className="gallery-page">
      <header className="gallery-topbar">
        <Link className="gallery-back" to={person ? `/title/${person.id}` : '/browse'}>
          <ArrowLeft size={18} />
          {person ? 'Title details' : 'Browse titles'}
        </Link>
        <Link className="gallery-logo" to="/browse">
          {wordmark}
        </Link>
      </header>
      <section className="gallery-heading">
        <h1>{person ? `${person.contributorName} · Photos` : `${recipient}’s photos`}</h1>
        <p>
          {person
            ? `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'}`
            : 'This collection is unavailable.'}
        </p>
      </section>
      {photos.length > 0 ? (
        <Dialog.Root
          open={selected !== null}
          onOpenChange={(open) => {
            if (!open) selectPhoto(null);
          }}
        >
          <div className="gallery-grid">
            {photos.map((image, index) => (
              <button
                ref={(element) => {
                  if (element) thumbnailRefs.current.set(index, element);
                  else thumbnailRefs.current.delete(index);
                }}
                key={`${image.src}-${index}`}
                className="gallery-thumbnail"
                aria-label={`Open memory ${index + 1}${image.caption ? `: ${image.caption}` : ''}`}
                onClick={(event) => {
                  triggerRef.current = event.currentTarget;
                  selectPhoto(index);
                }}
              >
                {failedImages.has(image.thumbnail || image.src) ? (
                  <span className="gallery-photo-failure">
                    <ImageOff size={30} />
                    <span>Photo unavailable</span>
                  </span>
                ) : (
                  <img
                    src={mediaUrl(image.thumbnail || image.src)}
                    alt={image.caption || `Memory ${index + 1} from ${person?.contributorName}`}
                    loading="lazy"
                    onError={() => markFailed(image.thumbnail || image.src)}
                  />
                )}
                <span className="gallery-thumbnail-number">
                  {String(index + 1).padStart(2, '0')}
                </span>
                {image.caption && (
                  <span className="gallery-thumbnail-caption">{image.caption}</span>
                )}
              </button>
            ))}
          </div>
          <Dialog.Portal>
            <Dialog.Content
              className="gallery-lightbox"
              aria-describedby="gallery-lightbox-description"
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                const explicitTrigger = triggerRef.current?.isConnected ? triggerRef.current : null;
                const fallback =
                  thumbnailRefs.current.get(lastSelected.current ?? 0) ||
                  thumbnailRefs.current.get(0);
                (explicitTrigger || fallback)?.focus();
                triggerRef.current = null;
              }}
              onTouchStart={(event) => {
                touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
              }}
              onTouchEnd={(event) => {
                if (!touchStart.current) return;
                const dx = event.changedTouches[0].clientX - touchStart.current.x;
                const dy = event.changedTouches[0].clientY - touchStart.current.y;
                if (Math.abs(dx) > 50 && Math.abs(dy) < 80) move(dx > 0 ? -1 : 1);
                touchStart.current = null;
              }}
            >
              <Dialog.Title className="gallery-sr-only">
                {person?.contributorName}’s memories
              </Dialog.Title>
              <div className="gallery-lightbox-toolbar">
                <span aria-live="polite">
                  {selected === null
                    ? ''
                    : `${String(selected + 1).padStart(2, '0')} / ${String(photos.length).padStart(2, '0')}`}
                </span>
                <Dialog.Close asChild>
                  <button aria-label="Close photo">
                    <X size={23} />
                  </button>
                </Dialog.Close>
              </div>
              <div className="gallery-lightbox-stage">
                {photo &&
                  (failedImages.has(photo.src) ? (
                    <div className="gallery-photo-failure" role="status">
                      <ImageOff size={34} />
                      <p>This photo couldn’t load. Try the next photo.</p>
                    </div>
                  ) : (
                    <img
                      key={photo.src}
                      src={mediaUrl(photo.src)}
                      alt={
                        photo.caption ||
                        `Memory ${(selected || 0) + 1} from ${person?.contributorName}`
                      }
                      onError={() => markFailed(photo.src)}
                      draggable={false}
                    />
                  ))}
                {photos.length > 1 && (
                  <>
                    <button
                      className="gallery-lightbox-prev"
                      aria-label="Previous photo"
                      onClick={() => move(-1)}
                    >
                      <ChevronLeft size={30} />
                    </button>
                    <button
                      className="gallery-lightbox-next"
                      aria-label="Next photo"
                      onClick={() => move(1)}
                    >
                      <ChevronRight size={30} />
                    </button>
                  </>
                )}
              </div>
              <Dialog.Description
                id="gallery-lightbox-description"
                className={photo?.caption ? 'gallery-lightbox-caption' : 'gallery-sr-only'}
              >
                {photo?.caption || `Photo ${(selected || 0) + 1} of ${photos.length}`}
              </Dialog.Description>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      ) : (
        <section className="gallery-empty">
          {person && (
            <div className="gallery-empty-image">
              <img
                src={mediaUrl(person.poster)}
                alt="Artwork for this upcoming birthday original"
              />
            </div>
          )}
          <div className="gallery-empty-copy">
            <h2>{person ? 'No photos yet' : 'Collection unavailable'}</h2>
            <p>
              {person
                ? 'Photos will appear here with this title.'
                : 'Choose another title from the collection.'}
            </p>
            <Link to={person ? `/title/${person.id}` : '/browse'}>
              {person ? 'Title details' : 'Browse titles'}
              <ArrowRight size={15} />
            </Link>
          </div>
        </section>
      )}
    </main>
  );
}
