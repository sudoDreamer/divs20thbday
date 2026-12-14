import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { createMemoryRouter, MemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import GalleryPage from './GalleryPage';
import type { Movie } from '../../lib/types';

afterEach(cleanup);

const person: Movie = {
  id: 'person-01',
  contributorName: 'Person 01',
  relationship: '',
  aliases: [],
  tags: [],
  displayOrder: 1,
  movieTitle: 'A little memory',
  synopsis: '',
  status: 'ready',
  revision: 'one',
  poster: '/poster.svg',
  backdrop: '/poster.svg',
  tallPoster: '/poster.svg',
  duration: 12,
  sources: {},
  chapters: [],
  photos: [
    { src: '/one.webp', thumbnail: '/one.webp', caption: 'First memory' },
    { src: '/two.webp', thumbnail: '/two.webp', caption: 'Second memory' },
  ],
};
const Location = () => <output data-testid="location">{useLocation().search}</output>;

it('supports keyboard photo navigation and returns focus to the opening thumbnail', async () => {
  render(
    <MemoryRouter>
      <GalleryPage person={person} mediaUrl={(path) => path} />
    </MemoryRouter>,
  );
  const first = screen.getByRole('button', { name: 'Open memory 1: First memory' });
  fireEvent.click(first);
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.keyDown(document, { key: 'ArrowRight' });
  expect(screen.getByText('02 / 02')).toBeTruthy();
  expect(screen.getByRole('dialog').querySelector('img')?.getAttribute('src')).toBe('/two.webp');
  fireEvent.click(screen.getByRole('button', { name: 'Close photo' }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(first);
});

it('opens a photo deep link, follows same-person query changes, and removes the query on close', async () => {
  const router = createMemoryRouter(
    [
      {
        path: '/title/:id/photos',
        element: (
          <>
            <GalleryPage person={person} mediaUrl={(path) => path} recipient="Divu" />
            <Location />
          </>
        ),
      },
    ],
    { initialEntries: ['/title/person-01/photos?photo=1&from=story'] },
  );
  render(<RouterProvider router={router} />);
  expect(screen.getByRole('dialog').querySelector('img')?.getAttribute('src')).toBe('/two.webp');
  await act(async () => {
    await router.navigate('/title/person-01/photos?photo=0&from=story');
  });
  expect(screen.getByRole('dialog').querySelector('img')?.getAttribute('src')).toBe('/one.webp');
  fireEvent.click(screen.getByRole('button', { name: 'Close photo' }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByTestId('location').textContent).toBe('?from=story');
  expect(document.activeElement).toBe(document.querySelectorAll('.gallery-thumbnail')[0]);
  expect(screen.getByRole('heading', { name: 'Person 01 · Photos' })).toBeTruthy();
});

it.each(['', '-1', '2', 'NaN', '1.5', 'Infinity'])(
  'does not open an invalid photo query %s',
  (query) => {
    render(
      <MemoryRouter initialEntries={[`/title/person-01/photos?photo=${query}`]}>
        <GalleryPage person={person} mediaUrl={(path) => path} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  },
);
