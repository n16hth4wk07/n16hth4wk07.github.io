#!/usr/bin/env python3
"""Audit a built Jekyll site the way a browser renders it, not the way the build reports it.

Serves an already-built tree (default: _site) and walks every page, failing on the
problems a green `jekyll build` cannot see:

  * page-level horizontal overflow at a given viewport width (mobile bleed from long
    unbreakable tokens, wide images, tables)
  * writeups that lost the theme's prose wrapper (a post whose own front matter says
    `layout: default` overrides the site default of `layout: post` -> raw HTML body)
  * a prose column that is not constrained / not using the theme ink colour

Usage:
    jekyll build -q -d _site          # note: script/verify builds to a temp dir, _site goes stale
    python3 scripts/audit-layout.py                                  # 390px pass, every page
    python3 scripts/audit-layout.py --prose --width 1400             # desktop + prose invariants
    python3 scripts/audit-layout.py --only 'posts/Article/*'
    python3 scripts/audit-layout.py --shot posts/Article/glassfish.html --shot-dir /tmp/shots

Exit 0 = every page clean, 1 = failures listed, 2 = nothing built / playwright missing.
"""
from __future__ import annotations

import argparse
import functools
import http.server
import sys
import threading
from pathlib import Path

# Reports the document overflow and, when it exists, the innermost element whose
# visible-overflow scrollWidth explains it (smallest delta = closest to the source).
OVERFLOW_JS = """() => {
  const d = document.documentElement, vw = d.clientWidth;
  const ov = d.scrollWidth - vw;
  let culprit = null;
  if (ov > 0) {
    let best = Infinity;
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.overflowX !== 'visible' || !el.clientWidth) continue;
      const delta = el.scrollWidth - el.clientWidth;
      if (delta > 2 && delta < best) {
        best = delta;
        culprit = {tag: el.tagName, cls: String(el.className || '').slice(0, 40),
                   client: el.clientWidth, scroll: el.scrollWidth};
      }
    }
  }
  return {ov, culprit};
}"""

PROSE_JS = """() => {
  const p = document.querySelector('.prose');
  if (!p) return null;
  const c = getComputedStyle(p);
  return {w: Math.round(p.getBoundingClientRect().width), fs: c.fontSize, ink: c.color};
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):  # keep the report readable
        pass


def serve(root: Path):
    srv = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0), functools.partial(Quiet, directory=str(root)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dir", default="_site", help="built site directory (default: _site)")
    ap.add_argument("--width", type=int, default=390, help="viewport width (default: 390)")
    ap.add_argument("--prose", action="store_true",
                    help="also assert the .prose wrapper, column width and ink colour")
    ap.add_argument("--only", default=None, help="glob filter on page path, e.g. 'posts/Article/*'")
    ap.add_argument("--shot", action="append", default=[], metavar="REL",
                    help="write a viewport screenshot for this page (repeatable)")
    ap.add_argument("--shot-dir", default="/tmp/shots")
    args = ap.parse_args()

    root = Path(args.dir).resolve()
    if not (root / "index.html").exists():
        print(f"no built site at {root}/index.html — run: jekyll build -q -d {args.dir}",
              file=sys.stderr)
        return 2

    pages = sorted(p.relative_to(root).as_posix() for p in root.rglob("*.html"))
    if args.only:
        pages = [p for p in pages if Path(p).match(args.only)]
    if not pages:
        print("no pages matched", file=sys.stderr)
        return 2

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("playwright not importable — pip install playwright && playwright install chromium",
              file=sys.stderr)
        return 2

    srv, base = serve(root)
    failures, checked = [], 0
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch(args=["--no-sandbox"])
            pg = b.new_page(viewport={"width": args.width, "height": 900})
            for rel in pages:
                pg.goto(f"{base}/{rel}", wait_until="domcontentloaded", timeout=20000)
                res = pg.evaluate(OVERFLOW_JS)
                checked += 1
                if res["ov"] > 0:
                    failures.append((rel, f"h-overflow {res['ov']}px via {res['culprit']}"))
                    continue
                if args.prose and rel.startswith("posts/") and Path(rel).name != "index.html":
                    m = pg.evaluate(PROSE_JS)
                    if not m:
                        failures.append((rel, "no .prose wrapper (post front matter layout override?)"))
                    elif args.width >= 1000 and (
                            m["w"] > 900 or m["fs"] != "16px"
                            or m["ink"] in ("rgb(0, 0, 0)", "rgb(255, 255, 255)")):
                        failures.append((rel, f"prose {m}"))
            if args.shot:
                shot_dir = Path(args.shot_dir)
                shot_dir.mkdir(parents=True, exist_ok=True)
                for rel in args.shot:
                    pg.goto(f"{base}/{rel.lstrip('/')}", wait_until="domcontentloaded", timeout=20000)
                    name = rel.strip("/").replace("/", "_")
                    if name.endswith(".html"):
                        name = name[:-5]
                    out = shot_dir / f"{name}_{args.width}.png"
                    # full_page=False on purpose: a long writeup is 1000x10000, and
                    # full-page captures blow past vision-model image dimension caps.
                    pg.screenshot(path=str(out), full_page=False)
                    print(f"shot  {out}")
            b.close()
    finally:
        srv.shutdown()

    for rel, why in failures[:20]:
        print(f"FAIL  {rel}   {why}")
    print(f"\n{checked - len(failures)}/{checked} pages clean at {args.width}px "
          f"({len(failures)} failing)")
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())
