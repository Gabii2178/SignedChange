# Phase F local browser check (Playwright + Google Chrome) against ops-browser-server.mjs.
# Simulates Cloudflare Access by adding a locally signed Cf-Access-Jwt-Assertion header.
# Local Miniflare only. Usage: python3 src/ops/tests/ops-browser-check.py [screenshot_dir]
import json, os, sys
from playwright.sync_api import sync_playwright
cfg = json.load(open('/tmp/sc-ops-browser.json'))
base = cfg['url'].rstrip('/')
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/sc-ops-screens'
os.makedirs(out, exist_ok=True)
res = []
def t(name, ok): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + name, flush=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/opt/google/chrome/chrome', args=['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'])
    ctx = b.new_context(); pg = ctx.new_page(); r = pg.goto(base + '/ops/')
    t('B1 no Access identity: /ops/ is the generic 404 JSON', r.status == 404 and pg.inner_text('body').strip() == '{"error":"not found"}')
    pg.screenshot(path=f'{out}/ops-unauthenticated.png'); ctx.close()
    visible = {}
    for role, tok in cfg['tokens'].items():
        for w, h, tag in [(1280, 800, 'desktop'), (390, 844, 'mobile')]:
            ctx = b.new_context(viewport={'width': w, 'height': h}, extra_http_headers={'Cf-Access-Jwt-Assertion': tok})
            pg = ctx.new_page(); errors = []; offorigin = []
            pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
            pg.on('pageerror', lambda e: errors.append(str(e)))
            pg.on('request', lambda q: offorigin.append(q.url) if not q.url.startswith(base) else None)
            pg.goto(base + '/ops/'); pg.wait_for_selector('#role:not(:empty)', timeout=10000); pg.wait_for_timeout(500)
            visible[role] = [x.inner_text() for x in pg.query_selector_all('nav button:not([hidden])')]
            pg.screenshot(path=f'{out}/ops-{role}-{tag}-overview.png', full_page=True)
            if tag == 'desktop':
                t(f'B2 {role}: no console errors, no off-origin requests, role label shown', not errors and not offorigin and pg.inner_text('#role') == role)
                if role in ('support_agent', 'ops_admin', 'super_admin'):
                    pg.click('nav button[data-view=payments]'); pg.wait_for_selector('table'); pg.wait_for_timeout(300)
                    t(f'B3 {role}: payments table renders; hostile account id shown as text, no script ran', pg.evaluate('window.__xss') is None and '<img src=x' in pg.inner_text('table'))
                    pg.screenshot(path=f'{out}/ops-{role}-payments.png', full_page=True)
                    pg.click('nav button[data-view=account]'); pg.fill('input[name=id]', 'acct-1'); pg.fill('input[name=reason]', 'Support ticket 9001 billing check'); pg.click('form button[type=submit]')
                    pg.wait_for_selector('#result table'); t(f'B4 {role}: account lookup with a recorded reason works', 'pay-1' in pg.inner_text('#result'))
                if role == 'support_viewer':
                    st = pg.evaluate("fetch('/ops/payments?limit=5&offset=0').then(r => r.status)")
                    t('B5 support_viewer: calling a hidden endpoint directly from the page is refused by the server (403)', st == 403)
                if role == 'super_admin':
                    pg.click('nav button[data-view=opsaudit]'); pg.wait_for_selector('table'); txt = pg.inner_text('table')
                    t('B6 super_admin: console audit shows the account lookup with its reason', 'account.lookup' in txt and 'Support ticket 9001' in txt)
                    pg.screenshot(path=f'{out}/ops-super_admin-audit.png', full_page=True)
            ctx.close()
    t('B7 visible navigation follows the role matrix', visible['support_viewer'] == ['Overview', 'Health'] and 'Staff' in visible['super_admin'] and 'Staff' not in visible['ops_admin'] and 'Receipts' not in visible['support_agent'])
    print(json.dumps(visible))
    b.close()
print(f'{sum(res)}/{len(res)}')
sys.exit(0 if all(res) else 1)
