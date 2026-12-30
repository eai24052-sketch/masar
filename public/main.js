import { $, el, svg, api, attempt, onForm, animate } from './core.js';

const map = $('.plan svg'), form = $('#plan'), trip = $('.trip');
let net, stops, buses = [], picking = 'from', skew = 0;

/** Straight along the grid with one 45 degree bend, like a printed diagram. Right side of the plan is the east. */
function bend(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.min(Math.abs(dx), Math.abs(dy));
  if (!d) return [[b.x, b.y]];
  const long = Math.abs(dx) > Math.abs(dy);
  const first = long ? [a.x + Math.sign(dx) * (Math.abs(dx) - d), a.y] : [a.x, a.y + Math.sign(dy) * (Math.abs(dy) - d)];
  return [first, [b.x, b.y]];
}
/** Always built in the line's own direction, so a trip backwards follows the same drawing */
function points(line, ids) {
  const forward = line.stops.indexOf(ids[0]) < line.stops.indexOf(ids.at(-1)), order = forward ? ids : [...ids].reverse();
  const list = [[stops[order[0]].x, stops[order[0]].y]];
  for (let i = 1; i < order.length; i++) list.push(...bend(stops[order[i - 1]], stops[order[i]]));
  return forward ? list : list.reverse();
}
const path = list => 'M' + list.map(p => p.join(' ')).join('L');

// Labels move aside where a line passes above the stop
const LABELS = { north: [78, 6], uni: [-46, -16], court: [56, 6], centre: [66, 32], market: [64, -14], south: [0, 34], library: [72, 28], museum: [44, -18], stadium: [0, 34], river: [0, 34], station: [0, 34], school: [0, 34], garden: [0, 34] };
function draw() {
  const tracks = net.lines.map(l => svg('path', { class: 'track ' + l.status, stroke: l.colour, d: path(points(l, l.stops)) }));
  const nodes = net.stops.map(s => {
    const [x, y] = LABELS[s.id] ?? [0, -20], text = svg('text', { x, y });
    text.textContent = s.name;
    const pick = () => { form[picking].value = s.id; picking = picking === 'from' ? 'to' : 'from'; if (form.from.value === form.to.value) picking = 'to'; else plan(); marks(); };
    return svg('g', { class: 'stop', 'data-id': s.id, transform: `translate(${s.x} ${s.y})`, tabindex: 0, role: 'button', 'aria-label': 'محطة ' + s.name, onclick: pick, onkeydown: e => { if (e.key === 'Enter') pick(); } },
      svg('circle', { class: 'hit', r: 26 }), svg('circle', { r: 9 }), text);
  });
  buses = net.lines.filter(l => l.status !== 'stopped').flatMap(l => {
    const total = l.rides.reduce((a, b) => a + b, 0), n = Math.max(2, Math.round((total * 2) / l.every));
    const track = tracks[net.lines.indexOf(l)];
    return Array.from({ length: n }, (_, i) => ({ track, offset: i / n, total: total * (l.status === 'delayed' ? 1.6 : 1), node: svg('g', { class: 'bus', style: { '--c': l.colour } }, svg('rect', { x: -10, y: -7, width: 20, height: 14, rx: 4 })) }));
  });
  map.replaceChildren(...tracks, svg('g', { class: 'route' }), ...buses.map(b => b.node), ...nodes);
  buses.forEach(b => { b.length = b.track.getTotalLength(); });
}
// One minute of service lasts four seconds here, and everyone sees the buses in the same place
animate(map, () => {
  const now = (Date.now() + skew) / 4000;
  for (const b of buses) {
    const p = (now / (b.total * 2) + b.offset) % 1, at = (p < .5 ? p * 2 : 2 - p * 2) * b.length;
    const a = b.track.getPointAtLength(at), c = b.track.getPointAtLength(Math.min(b.length, at + 1)), z = b.track.getPointAtLength(Math.max(0, at - 1));
    b.node.setAttribute('transform', `translate(${a.x} ${a.y}) rotate(${(Math.atan2(c.y - z.y, c.x - z.x) * 180) / Math.PI})`);
  }
});

function marks(on = new Set()) {
  map.querySelectorAll('.stop').forEach(n => { const id = n.dataset.id; n.classList.toggle('pick', id === form.from.value || id === form.to.value); n.classList.toggle('on', on.has(id)); });
}
const minutes = n => (n === 2 ? 'دقيقتان' : n <= 10 ? `${n} دقائق` : `${n} دقيقة`), count = n => (n === 1 ? 'محطة واحدة' : n === 2 ? 'محطتان' : `${n} محطات`);
async function plan() {
  map.classList.remove('routing'); $('.route', map).replaceChildren(); marks();
  let r;
  try { r = await api(`/route?from=${form.from.value}&to=${form.to.value}`); } catch (e) { trip.replaceChildren(el('p', {}, e.message)); return; }
  const line = id => net.lines.find(l => l.id === id);
  let wait = 0;
  $('.route', map).replaceChildren(...r.legs.map(leg => {
    const time = .25 + leg.stops.length * .16;
    const node = svg('path', { class: 'glow', pathLength: 1, stroke: line(leg.line).colour, d: path(points(line(leg.line), leg.stops)), style: { '--d': time + 's', '--w': wait + 's' } });
    wait += time;
    return node;
  }));
  map.classList.add('routing');
  marks(new Set(r.legs.flatMap(l => l.stops)));
  trip.replaceChildren(el('p', { class: 'total' }, el('b', {}, r.minutes), ' دقيقة مع الانتظار'),
    ...r.legs.map((l, i) => el('div', { class: 'leg', style: { '--c': line(l.line).colour } }, el('b', {}, `${i ? 'بدّل في' : 'اركب من'} ${stops[l.stops[0]].name}`), `${line(l.line).name}، ${count(l.stops.length - 1)}، ${minutes(l.minutes)}`)),
    el('p', { class: 'end' }, stops[form.to.value].name));
}
form.addEventListener('change', plan);
$('.swap').addEventListener('click', () => { [form.from.value, form.to.value] = [form.to.value, form.from.value]; plan(); });

attempt(async () => {
  net = await api('/network');
  skew = net.now - Date.now();
  stops = Object.fromEntries(net.stops.map(s => [s.id, s]));
  for (const name of ['from', 'to']) form[name].append(...net.stops.map(s => el('option', { value: s.id }, s.name)));
  form.from.value = 'airport'; form.to.value = 'river';
  $('.lines').append(...net.lines.map(l => el('li', { class: l.id === 'orange' && 'o', style: { '--c': l.colour } }, el('b', {}, l.name), el('span', {}, `${l.label}، كل ${minutes(l.every)}`))));
  $('[name=line]').append(...net.lines.map(l => el('option', { value: l.id }, l.name)));
  $('[name=kind]').append(...Object.entries(net.kinds).map(([id, name]) => el('option', { value: id }, name)));
  draw();
  await plan();
});
onForm($('#note'), async (data, f) => { const r = await api('/feedback', data); f.note.value = ''; $('.done', f).textContent = `وصلت ملاحظتك، رقمها ${r.code}`; });
