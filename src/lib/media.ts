const active = new Set<HTMLMediaElement>();
export function claimMedia(element: HTMLMediaElement) {
  for (const other of active) if (other !== element) other.pause();
  active.add(element);
  const release = () => {
    active.delete(element);
    element.removeEventListener('pause', release);
    element.removeEventListener('ended', release);
    element.removeEventListener('emptied', release);
  };
  element.addEventListener('pause', release, { once: true });
  element.addEventListener('ended', release, { once: true });
  element.addEventListener('emptied', release, { once: true });
  return release;
}
export function pauseAllMedia() {
  for (const element of active) element.pause();
  document
    .querySelectorAll('video,audio')
    .forEach((element) => (element as HTMLMediaElement).pause());
}
