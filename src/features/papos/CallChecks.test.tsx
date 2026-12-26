import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import CallChecks from './CallChecks';

const mocks = vi.hoisted(() => ({playPreview:vi.fn(),stopRingtone:vi.fn(),pulse:vi.fn(async()=>true),lang:'pt'}));
vi.mock('react-i18next',()=>({useTranslation:()=>({i18n:{language:mocks.lang}})}));
vi.mock('@/hooks/useRingtone',()=>({useRingtonePreview:()=>mocks}));
vi.mock('@/lib/vibration',()=>({testPulse:mocks.pulse}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{getSession:async()=>({data:{session:null}})}}}));
afterEach(()=>{cleanup();vi.clearAllMocks();vi.useRealTimers();mocks.lang='pt';});
it('stops after five seconds and on manual cancellation',()=>{
  vi.useFakeTimers();
  render(<CallChecks settings={{call_vibration_enabled:false}}/>);
  fireEvent.click(screen.getByText('Testar chamada'));
  expect(mocks.playPreview).toHaveBeenCalledWith(5000);
  expect(mocks.pulse).not.toHaveBeenCalled();
  act(()=>vi.advanceTimersByTime(5000));
  expect(mocks.stopRingtone).toHaveBeenCalled();
  fireEvent.click(screen.getByText('Testar chamada'));
  fireEvent.click(screen.getByText('Parar teste'));
  expect(screen.queryByRole('status')).toBeNull();
});
it('respects silent mode and tests vibration separately',async()=>{
  render(<CallChecks settings={{ringtone_pattern:'silent'}}/>);
  await act(async()=>{fireEvent.click(screen.getByText('Testar chamada'));});
  expect(mocks.playPreview).not.toHaveBeenCalled();
  expect(mocks.pulse).toHaveBeenCalledOnce();
});
it('does not certify unverified registrations',async()=>{
  render(<CallChecks settings={{}}/>);
  fireEvent.click(screen.getByText('Diagnosticar chamadas'));
  expect((await screen.findByText('CallKit')).parentElement).toHaveTextContent('Não verificado');
});
it.each(['pt','en','fr','ar','am','sn','sw','zu','yo','ln'])('renders controls in %s',lang=>{
  mocks.lang=lang;
  const {container}=render(<CallChecks settings={{}}/>);
  expect(container.firstChild).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr');
  expect(screen.getAllByRole('button')).toHaveLength(2);
  if(lang!=='en') expect(screen.queryByText('Test call')).toBeNull();
});