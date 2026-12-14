import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import FinalePage from './FinalePage';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('lets the birthday finale be skipped and replayed without requiring any media', () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  render(
    <MemoryRouter>
      <FinalePage
        people={[]}
        dedication="You are so loved."
        photos={[]}
        recipient="Divisha"
        age={20}
        mediaUrl={(path) => path}
      />
    </MemoryRouter>,
  );
  expect(screen.getByRole('heading', { name: 'Twenty years of you.' })).toBeTruthy();
  act(() => {
    vi.advanceTimersByTime(4500);
  });
  expect(screen.getByText('A whole world, with you in it.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
  expect(screen.getByRole('heading', { name: 'Happy 20th, Divisha.' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Replay finale' }));
  expect(screen.getByRole('heading', { name: 'Twenty years of you.' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'View all' }));
  expect(screen.getByText('You are so loved.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Happy 20th, Divisha.' })).toBeTruthy();
});
