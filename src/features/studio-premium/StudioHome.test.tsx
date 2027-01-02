// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import StudioHome from './StudioHome';

const mocks=vi.hoisted(()=>({pilot:true,status:{allowed:false,isError:false,data:{state:'none',admin:false,expires_at:null} as any,refetch:vi.fn()},request:vi.fn()}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'test-account'}})}));
vi.mock('@/components/brand/YamilookLogo',()=>({default:()=> <span>Yamilook</span>}));
vi.mock('@/components/BottomNav',()=>({default:()=>null}));
vi.mock('./access',()=>({get studioPilot(){return mocks.pilot;},useStudioAccess:()=>mocks.status,studioAccess:mocks.request}));
const show=()=>render(<MemoryRouter><StudioHome/></MemoryRouter>);
describe('Studio portal — YAMILOOK design preserves authorization',()=>{
  beforeEach(()=>{cleanup();mocks.pilot=true;mocks.status.allowed=false;mocks.status.isError=false;mocks.status.data={state:'none',admin:false,expires_at:null};vi.clearAllMocks();});
  it('shows the brand and navigation but hides modules from unauthorized accounts',()=>{
    show();expect(screen.getByText('Yamilook')).toBeTruthy();
    expect(screen.getByRole('link',{name:'Voltar ao MOKUBICO'}).getAttribute('href')).toBe('/mokubico');
    expect(screen.queryByText('Módulos do estúdio')).toBeNull();
    expect(screen.queryByText('Abrir sala de produção')).toBeNull();
  });
  it('requests access without bypassing approval',async()=>{
    mocks.request.mockResolvedValue({});
    show();fireEvent.click(screen.getByRole('button',{name:'Pedir acesso ao administrador'}));
    await waitFor(()=>expect(mocks.request).toHaveBeenCalledWith('request'));
    expect(screen.queryByText('Abrir sala de produção')).toBeNull();
  });
  it('shows the real MOKUBICO entry only with server authorization',()=>{
    mocks.status.allowed=true;mocks.status.data={state:'approved',admin:true,expires_at:'2099-01-01'};
    show();expect(screen.getByText('Módulos do estúdio')).toBeTruthy();
    expect(screen.getByRole('link',{name:'Abrir sala de produção'}).getAttribute('href')).toBe('/mokubico/sala');
    expect(screen.getByRole('link',{name:'Gerir autorizações'}).getAttribute('href')).toBe('/admin#studio');
  });
  it('does not expose studio actions when pilot is disabled',()=>{
    mocks.pilot=false;show();expect(screen.getByText('O piloto ainda não está activo.')).toBeTruthy();
    expect(screen.queryByText('Pedir acesso ao administrador')).toBeNull();
  });
});
