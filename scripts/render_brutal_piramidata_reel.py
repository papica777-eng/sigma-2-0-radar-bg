import asyncio
import functools
import http.server
import os
import shutil
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import edge_tts
from playwright.sync_api import sync_playwright

ROOT = Path(r"c:\Users\papic\PORTFOLIO\sigma-2-0-radar-bg")
DOCS_DIR = ROOT / "docs"
OUT_DIR = Path(r"C:\Users\papic\Videos\NAsvetlo_Reels")
OUT_DIR.mkdir(parents=True, exist_ok=True)
OUT_MP4 = OUT_DIR / "reel_22_v5_brutal_piramidata_radar.mp4"
MOJO_SCRIPT = ROOT / "scripts" / "mojo_reels_engine.mojo"

VOICE = "bg-BG-KalinaNeural"
VOICE_LINES = [
    (
        "Знаете ли при колко души отиват петдесет и три милиарда евро от данъците ви?",
        "€53,225 МЛРД. — ПРИ КОЛКО ДУШИ ОТИВАТ?",
    ),
    (
        "Това е реалният ни радар Мрежата. Половината държава — двадесет и шест милиарда и шестстотин милиона евро — отиват само в един процент от фирмите, свити до около петдесет крайни ядра.",
        "РЕАЛЕН РАДАР: 50% (€26,65 МЛРД.) В 1% ОТ ФИРМИТЕ",
    ),
    (
        "А ето и реалната Пирамида от Търговския регистър. Зад Пътно поддържане Сливен със сто петдесет и пет милиона евро и кариера за тридесет и пет години стоят четири етажа фирми с общ адрес на улица Владайска четиридесет и три в София.",
        "РЕАЛНАТА ПИРАМИДА: 4 ЕТАЖА · УЛ. ВЛАДАЙСКА 43",
    ),
    (
        "Осемдесет процента от капитала на България се концентрират при около триста души, заради които страдат над шест милиона граждани. Проверете всяко име и ЕИК в Пирамидата на На светло точка уебсайт.",
        "80% (€42,58 МЛРД.) ПРИ ~300 ДУШИ × 6 000 000+",
    ),
]


def win_to_wsl(p: Path) -> str:
    s = str(p.resolve()).replace("\\", "/")
    if len(s) >= 2 and s[1] == ":":
        return f"/mnt/{s[0].lower()}{s[2:]}"
    return s


def fmt_ass_time(sec: float) -> str:
    sec = max(0.0, sec)
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = int(sec % 60)
    cs = min(99, int(round((sec - int(sec)) * 100)))
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def build_ass(cues, ass_path: Path):
    header = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Brutal,Arial Black,56,&H00FFFFFF,&H0000D7FF,&H0008080C,&HAA000000,-1,0,0,0,100,100,0,0,1,5,3,2,54,54,230,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lines = [header]
    for st, en, text in cues:
        words = text.split()
        if not words:
            continue
        dur_cs = max(20, int((en - st) * 100))
        per = max(12, dur_cs // len(words))
        kara = " ".join(f"{{\\kf{per}}}{w}" for w in words)
        lines.append(f"Dialogue: 0,{fmt_ass_time(st)},{fmt_ass_time(en)},Brutal,,0,0,0,,{{\\an2\\fad(90,90)}}{kara}\n")
    ass_path.write_text("".join(lines), encoding="utf-8")


async def synth_voice(tmp_dir: Path):
    seg_files = []
    cues = []
    t = 0.25
    for idx, (spoken, caption) in enumerate(VOICE_LINES):
        mp3 = tmp_dir / f"v_{idx}.mp3"
        comm = edge_tts.Communicate(spoken, VOICE, rate="+6%", pitch="+0Hz")
        await comm.save(str(mp3))
        pr = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(mp3)],
            capture_output=True, text=True, check=True,
        )
        dur = float(pr.stdout.strip())
        seg_files.append(mp3)
        cues.append((t, t + dur, caption))
        t += dur + 0.28

    concat_txt = tmp_dir / "concat.txt"
    sil = tmp_dir / "sil.mp3"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", "0.28", "-q:a", "4", str(sil)],
        capture_output=True, check=True,
    )
    entries = []
    for i, sf in enumerate(seg_files):
        entries.append(f"file '{sf.as_posix()}'\n")
        if i < len(seg_files) - 1:
            entries.append(f"file '{sil.as_posix()}'\n")
    concat_txt.write_text("".join(entries), encoding="utf-8")
    voice_wav = tmp_dir / "voice.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-ar", "44100", "-ac", "2", str(voice_wav)],
        capture_output=True, check=True,
    )
    pr = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(voice_wav)],
        capture_output=True, text=True, check=True,
    )
    total_dur = float(pr.stdout.strip()) + 0.8
    return voice_wav, cues, total_dur


HUD_HTML = r"""<!DOCTYPE html>
<html lang="bg">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1080px; height: 1920px; overflow: hidden; background: #05070d; font-family: 'Segoe UI', Arial, sans-serif; color: #f8fafc; }
  canvas#radar { position: fixed; inset: 0; width: 1080px; height: 1920px; }
  .stage { position: fixed; inset: 0; display: flex; flex-direction: column; justify-content: space-between; padding: 84px 56px 340px; z-index: 2; }
  .top-bar { display: flex; justify-content: space-between; align-items: center; }
  .live-pill { display: inline-flex; align-items: center; gap: 12px; background: rgba(220,38,38,0.18); border: 2px solid #ef4444; color: #fecaca; padding: 10px 22px; border-radius: 999px; font-weight: 800; font-size: 24px; letter-spacing: 0.08em; }
  .live-dot { width: 14px; height: 14px; border-radius: 50%; background: #ef4444; box-shadow: 0 0 18px #ef4444; }
  .brand-tag { font-family: Consolas, monospace; font-size: 22px; font-weight: 700; color: #94a3b8; letter-spacing: 0.1em; }
  .hero-box { text-align: center; margin-top: 40px; }
  .kicker { font-family: Consolas, monospace; font-size: 26px; font-weight: 800; color: #f59e0b; letter-spacing: 0.12em; margin-bottom: 18px; }
  .big-num { font-size: 118px; font-weight: 900; line-height: 0.98; color: #ffffff; text-shadow: 0 0 42px rgba(239,68,68,0.65); letter-spacing: -0.03em; }
  .big-num span { color: #ef4444; }
  .sub-num { margin-top: 22px; font-size: 46px; font-weight: 900; color: #fbbf24; letter-spacing: 0.02em; }
  .chart-card { background: rgba(10,14,26,0.86); border: 2px solid rgba(239,68,68,0.45); border-radius: 24px; padding: 34px 36px; box-shadow: 0 24px 60px rgba(0,0,0,0.65); }
  .chart-title { font-family: Consolas, monospace; font-size: 23px; font-weight: 700; color: #cbd5e1; margin-bottom: 24px; letter-spacing: 0.06em; }
  .bar-row { margin-bottom: 22px; }
  .bar-head { display: flex; justify-content: space-between; font-size: 26px; font-weight: 800; margin-bottom: 10px; }
  .bar-track { width: 100%; height: 34px; background: rgba(148,163,184,0.16); border-radius: 10px; overflow: hidden; }
  .bar-fill { height: 100%; width: 0%; border-radius: 10px; transition: width 0.08s linear; }
  .fill-red { background: linear-gradient(90deg, #b91c1c, #ef4444, #f59e0b); box-shadow: 0 0 24px rgba(239,68,68,0.7); }
  .fill-amber { background: linear-gradient(90deg, #d97706, #fbbf24); }
  .fill-slate { background: linear-gradient(90deg, #475569, #64748b); }
  .gini-banner { display: flex; justify-content: space-between; align-items: center; margin-top: 14px; padding-top: 18px; border-top: 1px solid rgba(148,163,184,0.22); font-family: Consolas, monospace; font-size: 24px; }
  .gini-val { color: #ef4444; font-weight: 900; font-size: 32px; }
</style>
</head>
<body>
<canvas id="radar" width="1080" height="1920"></canvas>
<div class="stage">
  <div class="top-bar">
    <div class="live-pill"><span class="live-dot"></span><span>НА СВЕТЛО · РАДАР LIVE</span></div>
    <div class="brand-tag">ЦАИС ЕОП × ТРРЮЛНЦ × ЗМИП</div>
  </div>
  <div class="hero-box">
    <div class="kicker">МАТЕМАТИЧЕСКИ ОДИТ НА 17 419 ФИРМИ</div>
    <div class="big-num">€<span id="counter">0.00</span> МЛРД.</div>
    <div class="sub-num" id="ratioTxt">~300 ДУШИ × 6 000 000+ БЪЛГАРИ</div>
  </div>
  <div class="chart-card">
    <div class="chart-title">КОНЦЕНТРАЦИЯ НА ПУБЛИЧНИЯ КАПИТАЛ (ПАРЕТО)</div>
    <div class="bar-row">
      <div class="bar-head"><span>80% ОТ ПАРИТЕ (€42,58 МЛРД.)</span><span style="color:#ef4444;">~280–300 ДУШИ</span></div>
      <div class="bar-track"><div class="bar-fill fill-red" id="b1"></div></div>
    </div>
    <div class="bar-row">
      <div class="bar-head"><span>50% ОТ ДЪРЖАВАТА (€26,65 МЛРД.)</span><span style="color:#fbbf24;">~35–50 ЯДРА (1%)</span></div>
      <div class="bar-track"><div class="bar-fill fill-amber" id="b2"></div></div>
    </div>
    <div class="bar-row">
      <div class="bar-head"><span>ОСТАНАЛИТЕ 20% (€10,64 МЛРД.)</span><span style="color:#94a3b8;">16 300+ МАЛКИ ФИРМИ</span></div>
      <div class="bar-track"><div class="bar-fill fill-slate" id="b3"></div></div>
    </div>
    <div class="gini-banner">
      <span>КОЕФИЦИЕНТ НА ДЖИНИ (МОНОПОЛ = 1.00)</span>
      <span class="gini-val">GINI 0.9060</span>
    </div>
  </div>
</div>
<script>
const c = document.getElementById('radar');
const ctx = c.getContext('2d');
const W = 1080, H = 1920, CX = 540, CY = 820;
const blips = Array.from({length: 28}, (_, i) => ({
  a: (i * 137.5) * Math.PI / 180,
  r: 140 + ((i * 73) % 440),
  sz: 6 + (i % 5) * 3,
  hot: i % 4 === 0
}));
const t0 = performance.now();
function draw(now) {
  const sec = (now - t0) / 1000;
  ctx.fillStyle = '#05070d';
  ctx.fillRect(0, 0, W, H);
  // Subtle grid
  ctx.strokeStyle = 'rgba(56,189,248,0.06)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // Radar rings
  for (let r = 120; r <= 600; r += 120) {
    ctx.strokeStyle = r === 360 ? 'rgba(239,68,68,0.28)' : 'rgba(56,189,248,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(CX, CY, r, 0, Math.PI * 2); ctx.stroke();
  }
  // Rotating sweep beam
  const ang = sec * 2.1;
  const grad = ctx.createRadialGradient(CX, CY, 10, CX, CY, 600);
  grad.addColorStop(0, 'rgba(239,68,68,0.34)');
  grad.addColorStop(1, 'rgba(239,68,68,0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(CX, CY);
  ctx.arc(CX, CY, 600, ang - 0.55, ang);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(239,68,68,0.9)';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(CX, CY); ctx.lineTo(CX + Math.cos(ang)*600, CY + Math.sin(ang)*600); ctx.stroke();
  // Blips + network lines
  for (let i = 0; i < blips.length; i++) {
    const b = blips[i];
    const x = CX + Math.cos(b.a + sec*0.08) * b.r;
    const y = CY + Math.sin(b.a + sec*0.08) * b.r;
    if (i > 0) {
      const p = blips[i-1];
      const px = CX + Math.cos(p.a + sec*0.08) * p.r;
      const py = CY + Math.sin(p.a + sec*0.08) * p.r;
      ctx.strokeStyle = 'rgba(239,68,68,0.14)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
    }
    const pulse = 0.65 + 0.35 * Math.sin(sec * 6 + i);
    ctx.fillStyle = b.hot ? `rgba(239,68,68,${pulse})` : `rgba(56,189,248,${pulse*0.8})`;
    ctx.beginPath(); ctx.arc(x, y, b.sz, 0, Math.PI * 2); ctx.fill();
  }
  // Animate counters & bars
  const pCount = Math.min(1, sec / 2.2);
  document.getElementById('counter').textContent = (53.225 * (1 - Math.pow(1 - pCount, 3))).toFixed(2);
  document.getElementById('b1').style.width = (Math.min(1, Math.max(0, (sec - 0.8) / 1.8)) * 80) + '%';
  document.getElementById('b2').style.width = (Math.min(1, Math.max(0, (sec - 1.5) / 1.6)) * 50) + '%';
  document.getElementById('b3').style.width = (Math.min(1, Math.max(0, (sec - 2.2) / 1.4)) * 20) + '%';
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
</script>
</body>
</html>
"""

OUTRO_HTML = r"""<!DOCTYPE html>
<html lang="bg">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1080px; height: 1920px; overflow: hidden; background: radial-gradient(circle at 50% 38%, #1e0b12 0%, #05070d 72%); font-family: 'Segoe UI', Arial, sans-serif; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 80px 64px 300px; text-align: center; }
  .stamp { border: 8px solid #ef4444; color: #ef4444; font-family: Consolas, monospace; font-size: 48px; font-weight: 900; padding: 20px 38px; border-radius: 16px; transform: rotate(-4deg); box-shadow: 0 0 50px rgba(239,68,68,0.45); letter-spacing: 0.06em; margin-bottom: 56px; animation: slam 0.45s cubic-bezier(.2,.9,.3,1.2) forwards; }
  @keyframes slam { 0% { transform: scale(2.4) rotate(-12deg); opacity: 0; } 100% { transform: scale(1) rotate(-4deg); opacity: 1; } }
  h1 { font-size: 74px; font-weight: 900; line-height: 1.08; margin-bottom: 28px; }
  h1 span { color: #fbbf24; }
  p { font-size: 34px; color: #cbd5e1; line-height: 1.4; margin-bottom: 44px; max-width: 900px; }
  .url-box { background: rgba(239,68,68,0.16); border: 3px solid #ef4444; border-radius: 18px; padding: 26px 42px; font-family: Consolas, monospace; font-size: 34px; font-weight: 800; color: #fef08a; box-shadow: 0 0 36px rgba(239,68,68,0.35); }
  .sha { margin-top: 32px; font-family: Consolas, monospace; font-size: 20px; color: #64748b; }
</style>
</head>
<body>
  <div class="stamp">ДОКАЗАНО · GINI 0.906 · SHA-256</div>
  <h1>~300 ДУШИ ВЗИМАТ 80%<br/><span>6 000 000+ ПЛАЩАТ СМЕТКАТА</span></h1>
  <p>Вижте цялата 4-етажна ПИРАМИДА, всички 35 крайни собственици по чл. 63 ЗМИП и реалния граф МРЕЖАТА (544 възела · €39,14 млрд.).</p>
  <div class="url-box">nasvetlo.website/mrezhata.html#piramidata</div>
  <div class="sha">100% ОФИЦИАЛНИ ДЪРЖАВНИ РЕГИСТРИ · ЦАИС ЕОП × ТРРЮЛНЦ × МЕ × ЕРИК</div>
</body>
</html>
"""


def start_local_server(directory: Path):
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(directory))
    class QuietServer(socketserver.TCPServer):
        allow_reuse_address = True
        def finish_request(self, request, client_address):
            try:
                super().finish_request(request, client_address)
            except Exception:
                pass
    httpd = QuietServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def record_scene(playwright, url: str, duration_s: float, tmp_dir: Path, name: str, script_fn=None) -> Path:
    vid_dir = tmp_dir / f"rec_{name}"
    vid_dir.mkdir(parents=True, exist_ok=True)
    browser = playwright.chromium.launch(headless=True, args=["--enable-webgl", "--ignore-gpu-blocklist"])
    ctx = browser.new_context(
        viewport={"width": 1080, "height": 1920},
        device_scale_factor=1,
        record_video_dir=str(vid_dir),
        record_video_size={"width": 1080, "height": 1920},
        color_scheme="dark",
    )
    page = ctx.new_page()
    page.goto(url, wait_until="networkidle", timeout=30000)
    if script_fn:
        script_fn(page, duration_s)
    else:
        time.sleep(duration_s)
    video = page.video
    ctx.close()
    browser.close()
    raw_webm = Path(video.path())
    out_mp4 = tmp_dir / f"scene_{name}.mp4"
    subprocess.run(
        [
            "ffmpeg", "-y", "-i", str(raw_webm),
            "-t", f"{duration_s:.2f}",
            "-r", "30", "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920",
            "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p", "-an",
            str(out_mp4),
        ],
        capture_output=True, check=True,
    )
    return out_mp4


def scene_live_graph(page, dur_s: float):
    # Switch site to dark telemetry mode, scroll directly to the live interactive graph workspace,
    # and trigger the 5-hop PIRAMIDATA path so the real canvas animates the red-gold chain!
    page.evaluate("""() => {
      document.documentElement.setAttribute('data-theme', 'dark');
      const ws = document.getElementById('mrezhaWorkspace');
      if (ws) ws.scrollIntoView({behavior: 'instant', block: 'start'});
    }""")
    time.sleep(1.2)
    # Click Path Finder toggle and then click the PIRAMIDATA 5-hop preset path!
    page.evaluate("""() => {
      const btn = document.getElementById('togglePathFinderBtn');
      if (btn) btn.click();
    }""")
    time.sleep(0.5)
    page.evaluate("""() => {
      const preset = document.querySelector('.mrezha-preset-path-btn[data-to*="ВЕСЕЛИН"]');
      if (preset) preset.click();
    }""")
    time.sleep(1.0)
    # Scroll canvas container cleanly into center viewport and add kinetic red HUD badge overlay
    page.evaluate("""() => {
      const cc = document.getElementById('canvasContainer');
      if (cc) {
        cc.style.height = '1380px';
        cc.scrollIntoView({behavior: 'instant', block: 'center'});
      }
      const hud = document.createElement('div');
      hud.style.cssText = 'position:fixed;top:64px;left:48px;right:48px;z-index:99999;background:rgba(5,7,13,0.92);border:2px solid #ef4444;border-radius:16px;padding:18px 26px;color:#fff;font-family:Consolas,monospace;display:flex;justify-content:space-between;align-items:center;box-shadow:0 12px 40px rgba(239,68,68,0.45);';
      hud.innerHTML = '<span style="color:#ef4444;font-weight:900;font-size:24px;">● РЕАЛЕН ГРАФ МРЕЖАТА · 544 ВЪЗЕЛА</span><span style="color:#fbbf24;font-weight:900;font-size:24px;">€39,14 МЛРД.</span>';
      document.body.appendChild(hud);
    }""")
    # Let the real force/path animation breathe and gently pulse zoom via wheel events on canvas
    canvas = page.locator("#mrezhaCanvas")
    box = canvas.bounding_box()
    if box:
        cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        page.mouse.move(cx, cy)
        for step in range(8):
            page.mouse.wheel(0, -90 if step < 4 else 45)
            time.sleep(0.95)
    else:
        time.sleep(max(1.0, dur_s - 2.7))


def scene_live_piramidata(page, dur_s: float):
    # Open real #piramidata section in dark forensic mode and sequentially light up all 4 tiers from base to apex!
    page.evaluate("""() => {
      document.documentElement.setAttribute('data-theme', 'dark');
      const sec = document.getElementById('piramidata');
      if (sec) sec.scrollIntoView({behavior: 'instant', block: 'start'});
      const hud = document.createElement('div');
      hud.style.cssText = 'position:fixed;top:52px;left:48px;right:48px;z-index:99999;background:rgba(5,7,13,0.94);border:2px solid #f59e0b;border-radius:16px;padding:16px 26px;color:#fff;font-family:Consolas,monospace;display:flex;justify-content:space-between;align-items:center;box-shadow:0 12px 40px rgba(245,158,11,0.38);';
      hud.innerHTML = '<span style="color:#fbbf24;font-weight:900;font-size:24px;">▲ РЕАЛНАТА ПИРАМИДА (ТРРЮЛНЦ)</span><span style="color:#ef4444;font-weight:900;font-size:24px;">4 ЕТАЖА · €154,9M</span>';
      document.body.appendChild(hud);
      const style = document.createElement('style');
      style.textContent = '.piramida-tier { transition: all 0.45s cubic-bezier(.2,.9,.3,1.2) !important; } .tier-lit { transform: scale(1.045) !important; border-color: #ef4444 !important; box-shadow: 0 0 38px rgba(239,68,68,0.75) !important; background: rgba(185,28,28,0.22) !important; } .tier-apex-lit { transform: scale(1.06) !important; border-color: #10b981 !important; box-shadow: 0 0 44px rgba(16,185,129,0.85) !important; background: rgba(16,185,129,0.24) !important; }';
      document.head.appendChild(style);
    }""")
    time.sleep(1.0)
    # Light up tiers bottom -> top (Base -> L2 -> L3 -> L4 -> Apex)
    selectors = [".is-base", ".is-l2", ".is-l3", ".is-l4", ".is-apex"]
    for i, sel in enumerate(selectors):
        cls = "tier-apex-lit" if sel == ".is-apex" else "tier-lit"
        page.evaluate(f"""() => {{
          const el = document.querySelector('#piramidata {sel}');
          if (el) {{
            el.scrollIntoView({{behavior: 'smooth', block: 'center'}});
            el.classList.add('{cls}');
          }}
        }}""")
        time.sleep(1.65)
    # Smooth scroll down to the 7-concessionaire table (€1.27B)
    page.evaluate("""() => {
      const tbl = document.querySelector('.piramida-table-wrap');
      if (tbl) tbl.scrollIntoView({behavior: 'smooth', block: 'center'});
    }""")
    time.sleep(max(1.5, dur_s - 9.25))


def main():
    tmp_dir = Path(tempfile.mkdtemp(prefix="nasvetlo_brutal_v5_"))
    httpd, port = start_local_server(DOCS_DIR)
    base_url = f"http://127.0.0.1:{port}"
    try:
        print("[1/4] Synthesizing Bulgarian anchor voice (bg-BG-KalinaNeural)...")
        voice_wav, cues, total_dur = asyncio.run(synth_voice(tmp_dir))
        print(f"      Voice ready: {total_dur:.2f}s ({len(cues)} cues)")

        ass_path = tmp_dir / "subs.ass"
        build_ass(cues, ass_path)

        # Scene durations synced strictly to the 4 voice cues
        d1 = max(5.5, cues[0][1] + 0.35)
        d2 = max(9.5, cues[1][1] - cues[0][1] + 0.15)
        d3 = max(12.0, cues[2][1] - cues[1][1] + 0.15)
        d4 = max(6.5, total_dur - (d1 + d2 + d3) + 1.2)
        print(f"[2/4] Recording 4 live kinetic 1080x1920 30fps scenes ({d1:.1f}s + {d2:.1f}s + {d3:.1f}s + {d4:.1f}s)...")

        hud_file = tmp_dir / "hud_radar.html"
        hud_file.write_text(HUD_HTML, encoding="utf-8")
        outro_file = tmp_dir / "outro_stamp.html"
        outro_file.write_text(OUTRO_HTML, encoding="utf-8")

        with sync_playwright() as p:
            s1 = record_scene(p, hud_file.as_uri(), d1, tmp_dir, "01_radar_pareto")
            s2 = record_scene(p, f"{base_url}/mrezhata.html", d2, tmp_dir, "02_live_graph", scene_live_graph)
            s3 = record_scene(p, f"{base_url}/mrezhata.html#piramidata", d3, tmp_dir, "03_live_piramidata", scene_live_piramidata)
            s4 = record_scene(p, outro_file.as_uri(), d4, tmp_dir, "04_outro_stamp")

        print("[3/4] Synthesizing Mojo 1.1.0 SIMD dark audio bed (heartbeat + sub-bass impacts)...")
        bed_wav = tmp_dir / "mojo_bed.wav"
        impacts = f"0.2,{d1:.2f},{(d1+d2):.2f},{(d1+d2+d3):.2f}"
        mojo_cmd = [
            "wsl", "/home/user/.pixi/bin/mojo",
            win_to_wsl(MOJO_SCRIPT),
            "audio",
            win_to_wsl(bed_wav),
            f"{total_dur + 1.5:.2f}",
            impacts,
        ]
        subprocess.run(mojo_cmd, check=True)

        print("[4/4] Compositing kinetic xfade transitions + Mojo audio + Kalina voice + Hormozi ASS...")
        # Join 4 scenes with smooth 0.35s fade/wipe transitions
        o1 = d1 - 0.35
        o2 = o1 + d2 - 0.35
        o3 = o2 + d3 - 0.35
        ass_esc = str(ass_path).replace("\\", "/").replace(":", "\\:")

        fc = (
            f"[0:v][1:v]xfade=transition=wiperight:duration=0.35:offset={o1:.2f}[v01];"
            f"[v01][2:v]xfade=transition=slideup:duration=0.35:offset={o2:.2f}[v02];"
            f"[v02][3:v]xfade=transition=fadeblack:duration=0.35:offset={o3:.2f},ass='{ass_esc}'[vout];"
            f"[4:a]volume=1.18[vo];"
            f"[5:a]volume=0.36[bed];"
            f"[vo][bed]amix=inputs=2:duration=first:dropout_transition=2,loudnorm=I=-14:TP=-1.5:LRA=11[aout]"
        )

        subprocess.run(
            [
                "ffmpeg", "-y",
                "-i", str(s1), "-i", str(s2), "-i", str(s3), "-i", str(s4),
                "-i", str(voice_wav), "-i", str(bed_wav),
                "-filter_complex", fc,
                "-map", "[vout]", "-map", "[aout]",
                "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
                "-t", f"{total_dur:.2f}",
                str(OUT_MP4),
            ],
            check=True,
        )
        sz_mb = OUT_MP4.stat().st_size / (1024 * 1024)
        print(f"[OK] BRUTAL v5.0 REEL READY: {OUT_MP4} ({total_dur:.2f}s, {sz_mb:.2f} MB)")
    finally:
        httpd.shutdown()
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
