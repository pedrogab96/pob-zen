import { iconStyle, useMapSignal } from './desenho';

// The icon of a passive from the game's art, or a plain mark while the art is not here.
export function Icone({ n, size, icon }: { n: Pick<MapNode, 'type' | 'icon'>; size: number; icon?: string }) {
  useMapSignal();
  const style = iconStyle(icon ? { type: 'Normal', icon } : n, size);
  return style ? <span className="tree-ico" aria-hidden="true" style={style} /> : <span className="tree-ico noart" aria-hidden="true" style={{ width: size, height: size }}>◆</span>;
}
