export type V2 = [number, number];
export interface Road { id: number; name: string; cls: number; lanes: number; oneway: boolean; limit: number; width: number; round: boolean; bridge: boolean; passage: boolean; pts: V2[] }
export interface Signal { p: V2; d: V2; w: number; oneway: boolean; cls: number; g: number; phase: 0 | 1 }
export interface Crossing { p: V2; d: V2; w: number; lit: boolean }
export interface Building { id: number; name?: string; kind: string; h: number; min: number; roof?: string; color?: string; roofColor?: string; part?: boolean; outer: V2[]; holes: V2[][] }
export interface Area { kind: 'water' | 'wood' | 'park' | 'grass' | 'pitch'; river?: boolean; outer: V2[]; holes: V2[][] }
export interface CityMap {
  bounds: [number, number, number, number]; victory: V2; roads: Road[]; junctions: { p: V2; r: number }[];
  signals: Signal[]; crossings: Crossing[]; giveWay: { p: V2; d: V2; w: number; oneway: boolean }[];
  buildings: Building[]; areas: Area[]; bridges: { w: number; road: boolean; pts: V2[] }[]; paths: { w: number; area: boolean; pts: V2[] }[]; /** Настоящий контур проезжей части из OSM (area:highway), линии бордюров и точки с их высотой: raised, lowered, flush. */
  surfaces: { id: number; outer: V2[]; holes: V2[][] }[]; kerbLines: { pts: V2[]; kerb?: string }[]; kerbPoints: { p: V2; kerb: string }[];
  trees: V2[]; lamps: V2[]; stops: { p: V2; name: string }[];
  /** s — улица по-белорусски, ru — как она названа в roads, n — номер; outer — если здание нарисовано частями */
  addresses: { id: number; s: string; ru?: string; n: string; outer?: V2[] }[];
}
