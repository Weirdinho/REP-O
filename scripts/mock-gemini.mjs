// A stand-in for Google's streaming endpoint, used ONLY to test REPWISE's own streaming pipeline.
// It is not Gemini: passing against it does not prove the real Gemini integration works.
import http from 'node:http';
const PORT = Number(process.env.MOCK_GEMINI_PORT) || 3998;
let last = null;
const sse = (res, obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
const text = (t) => ({ candidates: [{ content: { role: 'model', parts: [{ text: t }] } }] });
const call = (name, args) => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name, args } }] } }] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
http.createServer(async (req, res) => {
  if (req.url === '/_last') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(last)); }
  let raw = ''; for await (const c of req) raw += c;
  const body = JSON.parse(raw || '{}');
  if (/:generateContent/.test(req.url)) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(text('Keep the load the same and add **one rep** per set.'))); }
  if (!/:streamGenerateContent/.test(req.url)) { res.statusCode = 404; return res.end('{}'); }
  const tools = (body.tools?.[0]?.functionDeclarations ?? []).map((f) => f.name);
  const prompt = String(body.contents?.[0]?.parts?.[0]?.text ?? body.contents ?? '');
  const mode = (/Athlete: (\w[\w-]*)/.exec(prompt.split('\n').filter((l) => l.startsWith('Athlete: ')).pop() ?? '') ?? [])[1] ?? 'plain';
  last = { mode, tools, model: req.url.split('/models/')[1]?.split(':')[0], system: String(body.systemInstruction?.parts?.[0]?.text ?? '').slice(0, 4000), prompt: prompt.slice(0, 60000) };
  if (mode === 'notools' && tools.length) { res.statusCode = 400; res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ error: { code: 400, status: 'INVALID_ARGUMENT', message: 'tools unsupported' } })); }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  const closed = new Promise((r) => res.on('close', r));
  const gap = Number(process.env.MOCK_GAP) || 250;
  const send = async (o) => { sse(res, o); await Promise.race([wait(gap), closed]); };
  if (mode === 'plan') {
    await send(text('## Push day\n\nYou trained **legs** twice this week, so '));
    await send(text('today stays upper body. Keep the loads the same.\n\n'));
    await send(call('show_workout', { title: 'Upper body push', exercises: [
      { name: 'Incline Dumbbell Press', sets: 4, reps: '8-10', restSec: 90, rpe: 8, muscles: ['Chest', 'Shoulders'], note: 'Slow lowering phase.' },
      { name: 'Lateral Raise', sets: 3, reps: '15', restSec: 60, muscles: ['Shoulders'] },
    ], notes: 'Stop 1-2 reps before failure.' }));
    await send(text('\n**Tip:** log every set so next week can be progressive.'));
  } else if (mode === 'long') {
    const para = 'Progressive overload means asking a little more of the muscle each week, whether that is an extra rep, a little more weight or a slightly better range of motion. '.repeat(3);
    for (const [h, extra] of [['Why it works', ''], ['How to apply it', '\n\n| Week | Focus | Change |\n| --- | --- | ---: |\n| 1 | Add reps | 10% |\n| 2 | Add load | 5% |\n'], ['Recovery', '\n\n- Sleep 7-9 hours\n- Keep protein steady\n'], ['What to track', '\n\n```\nsets x reps x kg\n```\n']]) {
      await send(text(`## ${h}\n\n${para}${extra}\n\n`));
    }
  } else if (mode === 'badblock') {
    await send(text('Here you go:\n\n'));
    await send(call('show_workout', { exercises: 'not-an-array', title: 5 }));
    await send(text('That is all.'));
  } else if (mode === 'macros') {
    await send(text('Your protein is on track.\n\n'));
    await send(call('show_macros', { items: [{ label: 'Protein', value: 120, unit: 'g', target: 150 }, { label: 'Calories', value: 2100, unit: 'kcal' }] }));
  } else if (mode === 'midfail') {
    await send(text('Part one of an answer that '));
    await send(text('will never finish'));
    res.destroy();
    return;
  } else if (mode === 'slow') {
    await send(text('First words arrive. '));
    await send(text('Second words arrive. '));
    await Promise.race([wait(60_000), closed]);
  } else if (mode === 'stall') {
    await send(text('Started, then silence. '));
    await Promise.race([wait(60_000), closed]);
  } else if (mode === 'empty') {
    sse(res, { candidates: [{ content: { role: 'model', parts: [{ text: '' }] } }] });
  } else {
    await send(text('Keep the load the same '));
    await send(text('and add **one rep** per set.'));
  }
  res.end();
}).listen(PORT, '127.0.0.1', () => console.log('mock gemini on', PORT));
