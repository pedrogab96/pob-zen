// The map is drawn by the app's own files (screen/js/tree), loaded as they are. These are the parts of them this screen uses.
interface MapNode {
  id: number; name?: string; type: string; icon?: string | null; x: number; y: number; allocated?: boolean; ascendancy?: string | null;
  weaponSet?: number | null; cost?: number | null; attribute?: string | null;
}
interface MapMark { id: number; allocated: boolean; weaponSet?: number }
interface MapPreview { id: number; green: Set<number>; red: Set<number> }
declare const TreeModel: {
  state: {
    loaded: boolean; mode: number; nodes: MapNode[]; byId: Map<number, MapNode>; bounds: unknown; stamp: number | undefined; currentAscend: string | null;
    compare: unknown; selected: MapNode | null; picked: number | null; hovered: MapNode | null; preview: MapPreview | null; searchIds: Set<number> | null;
  };
  isStart(n: MapNode): boolean;
  load(reply: unknown): void;
  mark(list: MapMark[]): MapMark[];
  unmark(list: MapMark[]): void;
};
declare const TreeViewport: {
  v: { x: number; y: number; k: number };
  resize(w: number, h: number): void;
  size(): { width: number; height: number };
  isFitNeeded(): boolean;
  refit(): void;
  zoom(f: number, x?: number, y?: number): void;
  pan(dx: number, dy: number): void;
};
declare const TreeArt: {
  init(onImage: () => void): Promise<void>;
  icon(n: Pick<MapNode, 'type' | 'icon'>): { x: number; y: number; w: number; h: number } | null;
  ready(): boolean;
  sheets(): { skills: { width: number; height: number } | null };
};
declare const TreeCanvas: {
  requestDraw(): void; rebuild(): void; drawNow(): void; measure(): void; screenOf(n: Pick<MapNode, 'x' | 'y'>): { x: number; y: number };
};
