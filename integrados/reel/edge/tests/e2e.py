import sys, time, threading, http.server, functools, json, os, io, base64
from playwright.sync_api import sync_playwright
site, photo, out = sys.argv[1:4]
here = os.path.dirname(os.path.abspath(__file__))
voz = open(os.path.join(here, "voz.wav"), "rb").read()
png = open(photo, "rb").read()
h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=site); h.log_message = lambda *a, **k: None
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
SCRIPT = {"title": "O Preço de uma Assinatura", "logline": "l", "synopsis": "Um CEO assume uma rota de entregas sob nome falso.",
  "characters": [{"name": "Evan", "gender": "m", "look": "man, glasses"}, {"name": "Maya", "gender": "f", "look": "woman, red coat"}],
  "scenes": [{"place": f"Local {i}", "visual": "rainy city street", "motion": ["zoom_in", "pan_left", "zoom_out", "pan_right", "zoom_in"][i],
              "lines": [{"speaker": "Evan" if i % 2 == 0 else "Maya", "text": f"Fala número {i} da cena, bem curta."}]} for i in range(5)]}
log = []; imgs = {"n": 0}
def api(route):
    p = route.request.url.split("/api")[1]; hd = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Expose-Headers": "X-Provider"}
    if route.request.method == "OPTIONS": return route.fulfill(status=204, headers=hd)
    log.append(p)
    if p == "/drama/inspire": return route.fulfill(status=502, headers=hd, content_type="application/json", body='{"error":"x","tried":[]}')
    if p == "/drama/script": return route.fulfill(headers=hd, content_type="application/json", body=json.dumps({"script": SCRIPT, "provider": "Groq", "tried": []}))
    if p == "/ai/status": return route.fulfill(headers=hd, content_type="application/json", body=json.dumps({"text": [{"id": "groq", "label": "Groq", "ready": True, "needsKey": True}], "image": [], "voice": []}))
    if p == "/ai/image":
        imgs["n"] += 1
        if imgs["n"] in (3, 4): return route.fulfill(status=502, headers=hd, body="falhou")   # cena 2: as duas tentativas falham → reserva
        return route.fulfill(headers={**hd, "X-Provider": "Cloudflare FLUX"}, content_type="image/png", body=png)
    if p == "/tts": return route.fulfill(headers={**hd, "X-Provider": "Edge TTS"}, content_type="audio/wav", body=voz)
    route.fulfill(status=404, headers=hd)
clip = open(os.path.join(here, "clip.mp4"), "rb").read()
def hf(route):
    u = route.request.url; hd = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*"}
    if route.request.method == "OPTIONS": return route.fulfill(status=204, headers=hd)
    log.append("hf")
    if u.endswith("/upload"): return route.fulfill(headers=hd, content_type="application/json", body='["/tmp/f.jpg"]')
    if u.endswith("/generate_video") or u.endswith("/process_video"): return route.fulfill(headers=hd, content_type="application/json", body='{"event_id":"e1"}')
    if u.endswith("/e1"): return route.fulfill(headers=hd, content_type="text/event-stream", body='event: complete\ndata: [{"video":{"path":"/tmp/v.mp4"}},5]\n\n')
    return route.fulfill(headers=hd, content_type="video/mp4", body=clip)
with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"]); ctx = b.new_context(viewport={"width": 390, "height": 844})
    def flow(out, first):
        p = ctx.new_page(); p.on("pageerror", lambda e: print("PAGEERROR", e)); p.route("**/api/**", api); p.route("**/*.hf.space/**", hf); p.on("requestfailed", lambda r: print("REQFAIL", r.url, r.failure))
        p.add_init_script(f"window.NEXUS={{api:'http://127.0.0.1:{port}/api'}};window.NEXUS_TEST={{}}")
        p.goto(f"http://127.0.0.1:{port}/")
        p.wait_for_selector("#idea")
        p.click("[data-g=ceo]"); p.click("#insp"); p.wait_for_function("document.querySelector('#idea').value.length>20")
        print("inspiração (reserva local):", p.input_value("#idea")[:60])
        p.click("#next"); p.select_option("#animate", "2"); p.select_option("#lipsync", "1"); p.click("[data-k=minutes] [data-v='1']"); p.set_input_files("#file", photo); p.wait_for_selector("#refs img")
        p.click("#gen")
        try: p.wait_for_selector("#go", timeout=20000)
        except Exception: print("TELA:", p.inner_text("main")[:400]); raise
        print("título:", p.text_content("h1"))
        p.click(".scene summary"); p.fill("textarea[data-i='0']", "Evan: Texto editado pelo usuário."); t0 = time.time()
        p.click("#go"); p.wait_for_selector("#out video", timeout=120000)
        print("status:", p.text_content("#st"), "| erro:", p.text_content("#e"), "| tempo:", round(time.time() - t0, 1))
        print("provedores:", p.evaluate("window.__done"))
        d = p.evaluate("async()=>{const b=await (await fetch(document.querySelector('#out video').src)).blob();const r=new FileReader();return await new Promise(o=>{r.onload=()=>o(r.result.split(',')[1]);r.readAsDataURL(b)})}")
        open(out, "wb").write(base64.b64decode(d))

        p.click("[data-go=works]"); p.wait_for_selector(".work")
        print("obras:", p.eval_on_selector_all(".work", "e=>e.map(x=>x.innerText.replace(/\\n/g,' | '))"))
        print("chamadas:", {k: log.count(k) for k in set(log)})
        p.screenshot(path=out + ".png")
        return p

    p1 = flow(out, True)
    n1 = {k: log.count(k) for k in set(log)}; log.clear(); imgs["n"] = 0
    p1.close(); flow(out + ".2.mp4", False)
    print("2ª rodada (cache) chamadas:", {k: log.count(k) for k in set(log)})
    b.close()
