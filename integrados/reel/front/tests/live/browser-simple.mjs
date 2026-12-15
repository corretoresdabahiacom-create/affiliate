// Caminho SIMPLES: foto + o que a pessoa diz + como é a cena → "Criar vídeo" → vídeo pronto, sem passar por seções/voz.
// (cabeçalho original:) Fluxo novo de criação por seções de 15 s, num navegador de verdade contra a API real (ff_live_backend + ff_sections + ff_voice_studio):
// feed limpo, seções (foto, o que a imagem faz, o que falar), divisão automática acima de 15 s, adicionar seção, gerar, vídeo REAL com som,
// editar e gerar de novo (sem cair no vídeo simulado), Publicar com Voltar e prévia.
// Uso: API em :8787 com EMBED_WORKERS=true, ff_sections e ff_voice_studio ligados → NEXUS_BROWSER=electron xvfb-run -a node tests/live/browser-sections.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, playback, serveFront, FRONT_URL } from './launch.mjs';
import { PNG } from './fixtures.mjs';
const API = process.env.NEXUS_API_URL ?? 'http://localhost:8787';
const WEB = new URL('../../web/', import.meta.url);
const html = readFileSync(new URL('index.html', WEB), 'utf8').replace('<head>', `<head><script>window.NEXUS_API_URL=${JSON.stringify(API)};window.NEXUS_FLAGS_ON=["ff_live_backend","ff_voice_studio","ff_sections"];</script>`);
const srv = serveFront(html);
const dir = mkdtempSync(join(tmpdir(), 'sec-'));
const AXE = readFileSync(new URL('../../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const res = []; const ok = (n, c, x = '') => { res.push(!!c); console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`); };
const words = (n, tag) => Array.from({ length: n }, (_, i) => `${tag}${i}`).join(' ');
const SCRIPT = `${words(18, 'a')}. ${words(18, 'b')}. ${words(18, 'c')}. ${words(18, 'd')}.`; // 72 palavras ≈ 28 s → 2 seções
const run = await launch({}); const p = run.page; const errs = [];
p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|net::ERR|Failed to load resource/.test(m.text())) errs.push(m.text()); });
p.on('response', async (r) => { if (r.url().includes('/api/v1/') && r.status() >= 400) console.log('HTTP', r.status(), r.request().method(), new URL(r.url()).pathname, (await r.text().catch(() => '')).slice(0, 300), '<=', (r.request().postData() || '').slice(0, 200)); });
const shot = (n) => p.screenshot({ path: join(dir, n + '.png') });
const secs = () => p.locator('[data-sec]').count();
const pick = async (i) => { await p.locator(`[data-sec="${i}"]`).click(); await p.waitForTimeout(80); };
const axe = (sel) => p.evaluate(async ([src, s]) => { if (!window.axe) { const sc = document.createElement('script'); sc.textContent = src; document.head.appendChild(sc); }
  const r = await window.axe.run(document.querySelector(s), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }); return r.violations.map((v) => `${v.id}: ${v.nodes.length}`); }, [AXE, sel]);

let put = null; p.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/sections')) put = JSON.parse(r.postData() || '{}'); });
try {
  await p.goto(FRONT_URL); await p.getByRole('button', { name: 'Pular' }).click();
  await p.fill('#live-email', `simple-${Date.now()}@test.dev`); await p.fill('#live-password', 'Sup3rSecret!pass'); await p.click('#live-signup-btn');
  await p.waitForFunction(() => window.nxMe, null, { timeout: 15000 });
  await p.locator('#consent-step [role=checkbox]').click(); await p.locator('#consent-step button:not([role])').last().click(); await p.waitForSelector('.tabbar', { timeout: 10000 });
  await p.click('.tab-create');
  ok('a tela mostra foto, fala e cena, e um único botão principal', (await p.locator('#photo-input').count()) === 1 && (await p.locator('#script').count()) === 1 && (await p.locator('#action').count()) === 1 && (await p.locator('#create-now').count()) === 1);
  ok('avisa com clareza que roupa e gestos do corpo ainda não são aplicados', /roupa e gestos do corpo ainda não são aplicados/.test(await p.locator('#action-note').innerText()));
  ok('"Criar vídeo" fica desligado sem foto e sem texto', await p.locator('#create-now').isDisabled());
  await p.locator('input[type=file][multiple]').first().setInputFiles([{ name: 'foto.png', mimeType: 'image/png', buffer: PNG }]);
  await p.fill('#script', SCRIPT); await p.fill('#action', 'sorrindo, câmera se aproximando devagar, vestindo terno azul');
  await shot('1-simples');
  await p.click('#create-now');
  await p.waitForSelector('#final-video', { timeout: 300000 }); const url = await p.locator('#final-video').getAttribute('src');
  ok('um toque em "Criar vídeo" leva ao vídeo REAL pronto', !!url && url.includes('/api/v1/storage/'), String(url).slice(0, 60));
  ok('as seções saíram sozinhas (72 palavras → 2 seções) e a cena foi para o servidor', !!put && put.sections.length === 2 && put.sections.every((x) => /terno azul/.test(x.action) && x.motion === 'zoom_in'), JSON.stringify(put && put.sections.map((x) => x.motion)));
  if (run.engine === 'electron') { await p.click('#final-video-play').catch(() => {}); await p.waitForTimeout(800); const pb = await playback(p, '#final-video'); ok('o vídeo toca no navegador', pb.ok, JSON.stringify({ ...pb, src: '…' })); }
  ok('sem erros de console', errs.length === 0, errs.slice(0, 2).join(' | '));
} catch (e) { ok('fluxo simples', false, String(e).slice(0, 400) + ' ERRS:' + errs.join(' / ').slice(0, 600)); await shot('falha').catch(() => {}); }
console.log('capturas em', dir); await run.close(); srv.close();
const bad = res.filter((x) => !x).length; console.log(`\nsimples (real): ${res.length - bad} OK, ${bad} falha(s)`); process.exit(bad ? 1 : 0);
