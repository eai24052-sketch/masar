import { z } from 'zod';
import { IN_SCOPE, audit, body, createApp, fail, insertRows, limit, newCode, scope, type Board, type Ctx } from './core.ts';
import { LINES, STOPS, rideMinutes, route, type Status } from './domain.ts';

const STATUS: Record<Status, string> = { running: 'يعمل بانتظام', delayed: 'متأخر', stopped: 'متوقف' };
const KINDS = { late: 'تأخر الحافلة', clean: 'النظافة', access: 'سهولة الوصول', thanks: 'شكر للسائق' } as const;
const lineName = (id: string) => LINES.find(l => l.id === id)?.name ?? id;

const app = createApp({
  tables: ['line_status', 'feedback'],
  seed: ({ DB }) => {
    const now = Date.now();
    return [
      insertRows(DB, 'line_status', ['line', 'status', 'updated_at'], LINES.map(l => [l.id, l.id === 'orange' ? 'delayed' : 'running', now])),
      insertRows(DB, 'feedback', ['code', 'owner', 'line', 'kind', 'note', 'created_at'], [
        [newCode(), '', 'orange', 'late', 'انتظرت 20 دقيقة عند محطة القطار', now - 4e6], [newCode(), '', 'red', 'thanks', 'السائق ساعد رجلاً كبيراً في السن', now - 9e6]])];
  },
});

const statuses = async (c: Ctx) => Object.fromEntries((await c.env.DB.prepare('SELECT line, status FROM line_status').all<{ line: string; status: Status }>()).results.map(r => [r.line, r.status])) as Record<string, Status>;

app.get('/network', async c => {
  const status = await statuses(c);
  return c.json({
    now: Date.now(), kinds: KINDS,
    stops: Object.entries(STOPS).map(([id, [name, x, y]]) => ({ id, name, x, y })),
    lines: LINES.map(l => ({ ...l, status: status[l.id], label: STATUS[status[l.id]!], rides: l.stops.slice(1).map((s, i) => rideMinutes(l.stops[i]!, s)) })),
  });
});
app.get('/route', async c => {
  const from = c.req.query('from') ?? '', to = c.req.query('to') ?? '';
  if (!Object.hasOwn(STOPS, from) || !Object.hasOwn(STOPS, to)) fail(400, 'اختر محطة البداية ومحطة الوصول');
  if (from === to) fail(400, 'اختر محطتين مختلفتين');
  const trip = route(from, to, await statuses(c));
  if (!trip) return fail(404, 'لا يوجد طريق الآن بسبب توقف أحد الخطوط');
  return c.json(trip);
});
app.post('/feedback', async c => {
  await limit(c, 'feedback', 8, 600);
  const input = await body(c, z.object({
    line: z.enum(LINES.map(l => l.id) as [string, ...string[]], 'اختر الخط'), kind: z.enum(['late', 'clean', 'access', 'thanks'], 'اختر الموضوع'),
    note: z.string().trim().min(5, 'اكتب ملاحظتك').max(300, 'اختصر الملاحظة إلى 300 حرف'),
  }));
  const code = newCode();
  await c.env.DB.prepare('INSERT INTO feedback (code, owner, line, kind, note, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(code, c.get('owner'), input.line, input.kind, input.note, Date.now()).run();
  await audit(c, 'ملاحظة راكب', code, 'public');
  return c.json({ code }, 201);
});

app.get('/staff/board', async c => {
  const [status, feedback] = await Promise.all([statuses(c),
    c.env.DB.prepare(`SELECT id, line, kind, note FROM feedback WHERE status = 'new' AND ${IN_SCOPE} ORDER BY created_at DESC LIMIT 100`).bind(scope(c)).all<{ id: number; line: string; kind: keyof typeof KINDS; note: string }>()]);
  const verbs: Record<Status, string> = { running: 'أعد التشغيل', delayed: 'أعلن تأخيراً', stopped: 'أوقف الخط' };
  return c.json<Board>({
    stats: [{ label: 'خط يعمل بانتظام', value: LINES.filter(l => status[l.id] === 'running').length }, { label: 'محطة', value: Object.keys(STOPS).length }, { label: 'ملاحظة جديدة', value: feedback.results.length }],
    columns: ['الخط', 'الموضوع', 'التفاصيل'],
    rows: [
      ...LINES.map(l => ({
        cells: [l.name, STATUS[status[l.id]!], `كل ${l.every} دقائق`], tone: ({ running: 'good', delayed: 'warn', stopped: 'bad' } as const)[status[l.id]!],
        actions: (Object.keys(verbs) as Status[]).filter(s => s !== status[l.id]).map(s => ({ label: verbs[s], path: `/staff/lines/${l.id}`, body: { status: s } })),
      })),
      ...feedback.results.map(f => ({ cells: [lineName(f.line), KINDS[f.kind], f.note], actions: [{ label: 'تمت المعالجة', path: `/staff/feedback/${f.id}` }] }))],
  });
});
app.post('/staff/lines/:id', async c => {
  const { status } = await body(c, z.object({ status: z.enum(['running', 'delayed', 'stopped']) }));
  const done = await c.env.DB.prepare('UPDATE line_status SET status = ?, updated_at = ? WHERE line = ?').bind(status, Date.now(), c.req.param('id')).run();
  if (!done.meta.changes) fail(404, 'الخط غير موجود');
  await audit(c, STATUS[status], lineName(c.req.param('id')));
  return c.json({ ok: true });
});
app.post('/staff/feedback/:id', async c => {
  const done = await c.env.DB.prepare(`UPDATE feedback SET status = 'answered' WHERE id = ?2 AND status = 'new' AND ${IN_SCOPE}`).bind(scope(c), Number(c.req.param('id'))).run();
  if (!done.meta.changes) fail(409, 'عولجت هذه الملاحظة من قبل');
  await audit(c, 'معالجة ملاحظة', c.req.param('id'));
  return c.json({ ok: true });
});

export default app;
