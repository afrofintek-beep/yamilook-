import { render, screen } from '@testing-library/react';
import { Capacitor } from '@capacitor/core';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Advertising from './Advertising';

vi.mock('@/components/advertising/AdsDashboard', () => ({
  AdsDashboard: () => <h1>Anúncios e créditos</h1>,
}));

function renderPromotionLink(platform: 'ios' | 'web' | 'android') {
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue(platform);
  render(
    <MemoryRouter initialEntries={['/advertising?promote=example-post']}>
      <Routes>
        <Route path="/advertising" element={<Advertising />} />
        <Route path="/discover" element={<h1>Descobrir</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('paid promotions', () => {
  it('keeps direct promotion links out of the native iOS app', async () => {
    renderPromotionLink('ios');

    expect(await screen.findByRole('heading', { name: 'Descobrir' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Anúncios e créditos' })).not.toBeInTheDocument();
  });

  it.each(['web', 'android'] as const)('keeps direct promotion links available on %s', platform => {
    renderPromotionLink(platform);

    expect(screen.getByRole('heading', { name: 'Anúncios e créditos' })).toBeInTheDocument();
  });
});
