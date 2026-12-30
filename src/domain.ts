export type Status = 'running' | 'delayed' | 'stopped';
export type Line = { id: string; name: string; colour: string; stops: string[]; every: number };
/** An invented city, drawn on a 1000 x 600 plan */
export const STOPS: Record<string, [name: string, x: number, y: number]> = {
  north: ['المرآب الشمالي', 500, 50], uni: ['الجامعة', 500, 140], court: ['المحكمة', 500, 230], centre: ['الساحة الكبرى', 500, 320], market: ['السوق القديم', 500, 410], south: ['المرآب الجنوبي', 500, 540],
  airport: ['المطار', 60, 140], expo: ['المعرض', 180, 140], hospital: ['المستشفى', 320, 140], library: ['المكتبة العامة', 650, 230], park: ['المتنزه', 790, 230], east: ['الحي الشرقي', 930, 230],
  west: ['الحي الغربي', 60, 320], factory: ['المنطقة الصناعية', 200, 320], bridge: ['الجسر', 350, 320], museum: ['المتحف', 650, 320], stadium: ['الملعب', 790, 410], river: ['الكورنيش', 930, 410],
  school: ['مجمع المدارس', 200, 480], garden: ['بساتين النخيل', 350, 480], station: ['محطة القطار', 650, 480],
};
export const LINES: Line[] = [
  { id: 'red', name: 'الخط الأحمر', colour: '#E4002B', stops: ['north', 'uni', 'court', 'centre', 'market', 'south'], every: 6 },
  { id: 'blue', name: 'الخط الأزرق', colour: '#0057B8', stops: ['west', 'factory', 'bridge', 'centre', 'museum', 'stadium', 'river'], every: 8 },
  { id: 'green', name: 'الخط الأخضر', colour: '#00843D', stops: ['airport', 'expo', 'hospital', 'uni', 'library', 'park', 'east'], every: 10 },
  { id: 'orange', name: 'الخط البرتقالي', colour: '#F27405', stops: ['factory', 'school', 'garden', 'market', 'station', 'museum', 'library'], every: 9 },
];
const CHANGE = 3;

/** Minutes between two stops, by distance on the plan */
export const rideMinutes = (a: string, b: string) => Math.max(2, Math.round(Math.hypot(STOPS[a]![1] - STOPS[b]![1], STOPS[a]![2] - STOPS[b]![2]) / 42));

export type Leg = { line: string; stops: string[]; minutes: number };
/** Dijkstra over (stop, line). Boarding costs half the headway, so changing buses has a real price. */
export function route(from: string, to: string, status: Record<string, Status>) {
  if (from === to) return null;
  const key = (stop: string, line: string) => `${stop}|${line}`;
  const best = new Map<string, number>(), back = new Map<string, string>();
  const open: { stop: string; line: string; cost: number }[] = [];
  const running = LINES.filter(l => status[l.id] !== 'stopped');
  const slow = (l: Line) => (status[l.id] === 'delayed' ? 1.6 : 1);
  const push = (stop: string, line: string, cost: number, previous?: string) => {
    const k = key(stop, line);
    if (cost >= (best.get(k) ?? Infinity)) return;
    best.set(k, cost);
    if (previous) back.set(k, previous);
    open.push({ stop, line, cost });
  };
  for (const l of running) if (l.stops.includes(from)) push(from, l.id, (l.every / 2) * slow(l));
  while (open.length) {
    open.sort((a, b) => b.cost - a.cost);
    const { stop, line, cost } = open.pop()!;
    const here = key(stop, line);
    if (cost > best.get(here)!) continue;
    if (stop === to) {
      const path = [here];
      while (back.has(path[0]!)) path.unshift(back.get(path[0]!)!);
      const legs: Leg[] = [];
      for (const step of path) {
        const [s, l] = step.split('|') as [string, string];
        const leg = legs.at(-1);
        if (leg?.line === l) { leg.minutes += rideMinutes(leg.stops.at(-1)!, s); leg.stops.push(s); } else legs.push({ line: l, stops: [s], minutes: 0 });
      }
      return { minutes: Math.round(cost), legs };
    }
    const l = LINES.find(x => x.id === line)!, i = l.stops.indexOf(stop);
    for (const next of [l.stops[i - 1], l.stops[i + 1]]) if (next) push(next, line, cost + rideMinutes(stop, next) * slow(l), here);
    for (const other of running) if (other !== l && other.stops.includes(stop)) push(stop, other.id, cost + CHANGE + (other.every / 2) * slow(other), here);
  }
  return null;
}
