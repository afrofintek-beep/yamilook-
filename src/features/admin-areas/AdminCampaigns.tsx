import { Link, useLocation } from 'react-router-dom';
import {ReleaseAdmin} from '@/features/ReleaseCenter';
import { CampaignHub } from '@/components/admin/CampaignHub';
import { AdminAreaPage } from './AdminAreas';
export default function AdminCampaigns() {
  const {pathname}=useLocation();
  const invites=pathname==='/admin/convites';
  return <AdminAreaPage area="admin_campaigns">
  {pathname==='/admin/actualizacoes'?<ReleaseAdmin/>:<>
    <nav className="grid grid-cols-2 rounded-xl bg-muted p-1">{['campanhas','convites'].map((name,i)=><Link key={name} className="text-center py-3 text-sm rounded-lg aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground" aria-current={pathname==='/admin/'+name?'page':undefined} to={'/admin/'+name}>{i?'Convites':'Campanhas'}</Link>)}</nav>
    <CampaignHub key={pathname} invites={invites}/>
  </>}
  </AdminAreaPage>;
}