import './kumosi-scene.css';

export type Scene = 'searching' | 'hosting' | 'reading' | 'sent' | 'connected';
/** Where devices light up on the orbit, clockwise from the top, in degrees. Order of arrival, not direction. */
const SPOTS = [38, 142, 218, 322, 90, 270];

/** Decorative: the status text beside it says the same in words. Artwork follows the canonical diagonal symbol. */
export function KumosiScene({ scene, found = 0 }: { scene: Scene; found?: number }) {
  return <div className="kumosi-scene" data-scene={scene} aria-hidden="true">
    <i className="kumosi-wave" /><i className="kumosi-wave" /><i className="kumosi-wave" />
    <i className="kumosi-orbit kumosi-turning" />
    <i className="kumosi-heads kumosi-turning">{[118, 298].map(angle => <b key={angle}
      style={{ transform: `rotate(${angle}deg) translateY(calc(var(--orbit) * -1))` }} />)}</i>
    {scene === 'searching' && SPOTS.slice(0, found).map(angle => <i key={angle} className="kumosi-spot"
      style={{ transform: `rotate(${angle}deg) translateY(calc(var(--orbit) * -1))` }}><b /></i>)}
    <svg viewBox="0 0 240 240" fill="none">
      <g className="kumosi-arcs" stroke="#63E5CA" strokeWidth="6" strokeLinecap="round">
        <path pathLength={100} d="M120 38A82 82 0 0 1 120 202" />
        <path pathLength={100} d="M120 202A82 82 0 0 1 120 38" />
      </g>
      <g transform="translate(64 61.5) scale(.7)">
        <g className="kumosi-me" fill="#FFFFFF"><circle cx="46" cy="35" r="18" /><path d="M12 87a34 34 0 0 1 68 0H64a18 18 0 0 0-36 0Z" /></g>
        <g className="kumosi-other" fill="#63E5CA"><circle cx="114" cy="91" r="18" /><path d="M80 143a34 34 0 0 1 68 0h-16a18 18 0 0 0-36 0Z" /></g>
      </g>
    </svg>
  </div>;
}
