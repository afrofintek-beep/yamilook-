import {useEffect,useRef,useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './NjilaWeb.css';
import {Navigation,Search,Mic,Maximize,Minimize,LocateFixed,Plus,Minus,Compass,Bookmark,Share2,Layers,Route,ShieldCheck,X,MapPin} from 'lucide-react';

type Place={name:string;lat:number;lon:number};
const places:Place[]=[
 {name:'Luanda · Marginal',lat:-8.8118,lon:13.2352},
 {name:'Ilha de Luanda',lat:-8.7906,lon:13.2222},
 {name:'Talatona',lat:-8.918,lon:13.188},
 {name:'Kilamba',lat:-9.003,lon:13.277},
 {name:'Benguela',lat:-12.578,lon:13.405},
 {name:'Lobito',lat:-12.348,lon:13.546},
 {name:'Huambo',lat:-12.776,lon:15.739},
 {name:'Lubango',lat:-14.916,lon:13.492},
 {name:'Cabinda',lat:-5.555,lon:12.19}
];
const key='njila:public-favourites:v1';
const fold=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
type Props={destination?:{lat:number;lon:number};expanded?:boolean;toggle?:()=>void;directions?:()=>void};
export default function NjilaWeb({destination,expanded=true,toggle,directions}:Props){
 const host=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null);
 const selected=new URLSearchParams(location.search).get('local');
 const [choice,choose]=useState<Place|null>(()=>destination?null:places.find(p=>p.name===selected)??places[0]);
 const target=choice??{name:'Localização partilhada',...destination!};
 const {lat,lon}=target;
 const [sat,setSat]=useState(true),[tilt,setTilt]=useState(false),[query,setQuery]=useState(''),[open,setOpen]=useState(false);
 const [note,notify]=useState(''),[saved,save]=useState<string[]>(()=>{try{const a=JSON.parse(localStorage.getItem(key)||'[]');return places.filter(p=>Array.isArray(a)&&a.includes(p.name)).map(p=>p.name)}catch{return []}});
 const [full,setFull]=useState(Boolean(document.fullscreenElement));
 const speech=useRef<{abort():void}|null>(null);
 const [listening,listen]=useState(false);
 useEffect(()=>{const sync=()=>setFull(Boolean(document.fullscreenElement));document.addEventListener('fullscreenchange',sync);return()=>{document.removeEventListener('fullscreenchange',sync);speech.current?.abort()}},[]);
 useEffect(()=>{if(!note)return;const id=setTimeout(()=>notify(''),4500);return()=>clearTimeout(id)},[note]);
 useEffect(()=>{
  if(!host.current)return;
  const m=L.map(host.current,{zoomControl:false,attributionControl:false,maxZoom:19}).setView([lat,lon],choice?15:17);
  map.current=m;
  const tiles=L.tileLayer(sat?'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}':'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,referrerPolicy:'origin'});
  tiles.on('tileerror',()=>notify('Algumas imagens não carregaram. Tenta a outra vista.')).addTo(m);
  L.marker([lat,lon],{title:target.name,icon:L.divIcon({className:'pin',iconSize:[36,36],iconAnchor:[18,42],html:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M2 11 12 2 22 11V22H15V14H9V22H2Z"/></svg>'})}).addTo(m);
  let userPoint:L.CircleMarker|undefined;
  m.on('locationfound',e=>{userPoint?.remove();userPoint=L.circleMarker(e.latlng,{radius:7,color:'white',fillColor:'#2184EA',fillOpacity:1}).addTo(m);m.fitBounds([[e.latlng.lat,e.latlng.lng],[lat,lon]],{padding:[50,70],maxZoom:17})});
  m.on('locationerror',()=>notify('Localização indisponível. Verifica a permissão do navegador.'));
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(()=>m.invalidateSize());
  observer?.observe(host.current);
  return()=>{observer?.disconnect();m.stopLocate();m.remove();map.current=null};
 },[lat,lon,sat,choice,target.name]);
 function dictate(){
  if(listening){speech.current?.abort();return}
  const api=window as any, Voice=api.SpeechRecognition||api.webkitSpeechRecognition;
  if(!Voice){notify('Pesquisa por voz indisponível neste navegador. Escreve o destino.');return}
  try{const s=new Voice();speech.current=s;s.lang='pt-AO';s.onresult=(e:any)=>{setQuery(e.results[0][0].transcript);setOpen(true)};
   s.onerror=()=>notify('Não foi possível ouvir. Verifica a permissão do microfone.');s.onend=()=>listen(false);s.start();listen(true)
  }catch{listen(false);notify('Microfone indisponível.')}
 }
 const matches=places.filter(p=>fold(p.name).includes(fold(query))).sort((a,b)=>Number(saved.includes(b.name))-Number(saved.includes(a.name)));
 function pick(p:Place|null){choose(p);setQuery('');setOpen(false);notify('')}
 function bookmark(){
  const next=saved.includes(target.name)?saved.filter(n=>n!==target.name):[...saved,target.name];
  try{localStorage.setItem(key,JSON.stringify(next));save(next);notify(next.length>saved.length?'Guardado neste dispositivo.':'Removido dos favoritos.')}catch{notify('Não foi possível guardar.')}
 }
 async function share(){
  const url=new URL('/njila',location.origin);url.searchParams.set('local',target.name);
  try{if(navigator.share)await navigator.share({title:target.name,url:url.href});else{await navigator.clipboard.writeText(url.href);notify('Ligação copiada.')}}catch(e){if((e as Error).name!=='AbortError')notify('Partilha indisponível.')}
 }
 async function resize(){
  if(toggle)return toggle();
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{notify('Ecrã inteiro indisponível.')}
 }
 const shrink=toggle?expanded:full;
 return <div className={'nj2'+(destination?'':' nj2-demo')} onKeyDown={e=>{if(e.key==='Escape')setOpen(false)}}>
 <header><b><Navigation/>NJILA <span>Maps</span></b>
 <form onSubmit={e=>{e.preventDefault();if(matches.length)pick(matches[0]);else setOpen(true)}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setOpen(false)}}>
 <Search/><input aria-label="Pesquisar destino" placeholder="Para onde vamos?" value={query} onFocus={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);setOpen(true)}}/>
 <button type="button" aria-label="Pesquisa por voz" aria-pressed={listening} onClick={dictate}><Mic/></button>
 {open&&<div className="results">{destination&&<button type="button" onClick={()=>pick(null)}><ShieldCheck/>Localização partilhada</button>}
 {matches.map(p=><button type="button" key={p.name} onClick={()=>pick(p)}>{saved.includes(p.name)?<Bookmark/>:<MapPin/>}{p.name}</button>)}{!matches.length&&'Sem resultados na lista de locais.'}</div>}
 </form>
 <aside>{destination?<><ShieldCheck/>Acesso autorizado</>:'YAMILOOK · Locais públicos'}
 <button aria-label={shrink?'Reduzir mapa':'Ecrã inteiro'} onClick={resize}>{shrink?<Minimize/>:<Maximize/>}</button></aside></header>
 <div className="stage" onPointerDown={()=>setOpen(false)}>
 <div ref={host} className={'plane'+(tilt?' tilt':'')}/>
 <div className="tools">
 <button aria-label="Centrar no destino" onClick={()=>map.current?.setView([lat,lon],17)}><Compass/></button>
 <button aria-label="Aproximar" onClick={()=>map.current?.zoomIn()}><Plus/></button>
 <button aria-label="Afastar" onClick={()=>map.current?.zoomOut()}><Minus/></button>
 <button aria-label="A minha localização" onClick={()=>map.current?.locate({timeout:12000})}><LocateFixed/></button></div>
 <div className="modes"><Layers/><button aria-pressed={!sat} onClick={()=>setSat(false)}>Mapa</button><button aria-pressed={sat} onClick={()=>setSat(true)}>Satélite</button><button title="Perspectiva inclinada" aria-pressed={tilt} onClick={()=>setTilt(!tilt)}>3D</button></div>
 <article><div><small>{choice?'NJILA · ANGOLA':'AFROLOC'}</small>{choice&&<button aria-label="Guardar nos favoritos" aria-pressed={saved.includes(target.name)} onClick={bookmark}><Bookmark/></button>}
 {destination&&choice&&<button aria-label="Voltar à localização partilhada" onClick={()=>pick(null)}><X/></button>}</div>
 <strong>{target.name}</strong><div>{choice?<a className="go" href={'https://www.google.com/maps/dir/?api=1&destination='+lat+','+lon} target="_blank" rel="noopener noreferrer"><Route/>Como chegar ↗</a>:<button className="go" onClick={directions}><Route/>Como chegar</button>}
 {choice&&<button onClick={share} aria-label="Partilhar local"><Share2/></button>}</div></article>
 {note&&<div className="notice" role="alert">{note}</div>}</div>
 <footer><b style={{fontSize:15}}>yamilook</b>{sat?<span>© Esri · Maxar · Earthstar Geographics · GIS User Community</span>:<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>}</footer>
 </div>
}
