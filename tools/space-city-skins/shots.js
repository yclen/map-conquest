// Pictures of space-cities.html, with a hidden browser: the whole page, each world, and the page as a phone shows it.
//   node tools/space-city-skins/shots.js [desk|phone]      -> shots/   (the two can run side by side)
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), R = path.join(__dirname, '..', '..'), OUT = path.join(R, 'shots');
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shots-')), page = 'file:///' + path.join(R, 'space-cities.html').replace(/\\/g, '/');
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((ok, no) => { let s = ''; b.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); setTimeout(() => no(new Error('no browser')), 20000); });
  const ws = new WebSocket(url), wait = new Map(); let n = 0; await new Promise(ok => ws.onopen = ok);
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const [ok, no] = wait.get(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); } else if (m.method === 'Runtime.exceptionThrown') console.log('page error:', m.params.exceptionDetails.exception?.description); };
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  function send(method, params = {}, s) { return new Promise((ok, no) => { wait.set(++n, [ok, no]); ws.send(JSON.stringify({ id: n, method, params, sessionId: s })); }); }
  const P = (m, p) => send(m, p, sessionId), js = async x => (await P('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result.value;
  await P('Page.enable'); await P('Runtime.enable');
  async function open(width, k) {
    await P('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: k, mobile: false }); await P('Page.navigate', { url: page });
    for (let t = 0; t < 100 && await js('document.documentElement.dataset.ready') !== '1'; t++) await new Promise(ok => setTimeout(ok, 100));
    await js('document.fonts.ready.then(() => 1)'); await new Promise(ok => setTimeout(ok, 300));
  }
  async function shot(name, sel, part) {           // (part: a third of the page, as a browser can't picture one so long in one go)
    const r = await js(`(() => { const a = ${sel ? `document.querySelector('${sel}').getBoundingClientRect()` : '{ left: 0, top: -scrollY, width: innerWidth, height: document.documentElement.scrollHeight }'}; return { x: a.left, y: a.top + scrollY, width: a.width, height: a.height }; })()`);
    if (part) { r.height = Math.ceil(r.height / 3); r.y += (part - 1) * r.height; }
    const { data } = await P('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...r, scale: 1 } }); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64')); console.log(name, Math.round(r.width), Math.round(r.height));
  }
  const only = process.argv[2];
  if (only !== 'phone') {
  await open(1240, 1); await shot('space-cities-all'); console.log('wider than the screen:', await js('document.documentElement.scrollWidth - innerWidth'));
  await open(1240, 2); await shot('biggest-cities', '#top');
  for (const [k, w] of ['moon', 'aries', 'vulcan', 'hephaestus', 'athena', 'hermes', 'triton', 'amphitrite'].entries()) await shot(`world-${k + 1}-${w}`, '#' + w);
  }
  if (only !== 'desk') { await open(390, 2); for (const k of [1, 2, 3]) await shot('phone-' + k, null, k); console.log('phone, wider than the screen:', await js('document.documentElement.scrollWidth - innerWidth'));
  }
  await send('Browser.close').catch(() => {}); ws.close(); b.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* still in use: the system clears it */ } });
})().catch(e => { console.error(e); process.exit(1); });
