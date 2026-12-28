#!/usr/bin/env python3
"""Submit and check the WhatsApp templates in content/whatsapp/templates.json.

  python3 scripts/whatsapp/templates.py status            # what Meta has, and each status
  python3 scripts/whatsapp/templates.py submit            # submit any template not yet there
  python3 scripts/whatsapp/templates.py submit --only call_booked_parent
  python3 scripts/whatsapp/templates.py webhook           # point 360dialog's replies at the site (asks for WA_SECRET too)

The script asks for the 360dialog API key when it starts (hidden as you paste).
Setting WA_API_KEY in the environment skips the question.

Default provider is 360dialog (key = the 360dialog API key). For Meta direct set
WA_PROVIDER=meta, WA_API_KEY=<system user token> and WA_WABA_ID=<WhatsApp Business
Account id>. The key is read from the environment only; never commit it.
Approval usually takes minutes to a few hours. A REJECTED template comes back
with a reason in `status`; fix the wording in the JSON, rename it (_v2) and
update api/_wa-flows.js to match.
"""
import json
import os
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SPEC = json.load(open(os.path.join(ROOT, 'content', 'whatsapp', 'templates.json')))['templates']

PROVIDER = os.environ.get('WA_PROVIDER', '360dialog')
KEY = os.environ.get('WA_API_KEY', '').strip()
if not KEY:
    # No key in the environment: ask for it without showing it on screen or
    # leaving it in the shell history (28 December 2026).
    import getpass
    KEY = getpass.getpass('Paste your 360dialog API key, then press Enter (nothing will show as you paste): ').strip()
if not KEY:
    sys.exit('No key given, so nothing was sent.')
if PROVIDER == 'meta':
    BASE = f"https://graph.facebook.com/v21.0/{os.environ['WA_WABA_ID']}/message_templates"
    HEAD = {'Authorization': f'Bearer {KEY}'}
else:
    BASE = 'https://waba-v2.360dialog.io/v1/configs/templates'
    HEAD = {'D360-API-KEY': KEY}


def call(method, url, body=None):
    req = urllib.request.Request(url, method=method, headers={**HEAD, 'Content-Type': 'application/json'},
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        return {'error': e.code, 'detail': e.read().decode()[:500]}


def existing():
    r = call('GET', BASE + ('?limit=200' if PROVIDER == 'meta' else '?limit=200'))
    items = r.get('data') or r.get('waba_templates') or []
    return {t['name']: t for t in items}


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'status'
    only = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else None
    have = existing() if cmd in ('status', 'submit') else {}
    if cmd == 'status':
        for t in SPEC:
            h = have.get(t['name'])
            print(f"{t['name']:28} {t['category']:9} {(h or {}).get('status', 'NOT SUBMITTED'):12} {(h or {}).get('rejected_reason', '') or ''}")
        return
    if cmd == 'submit':
        for t in SPEC:
            if only and t['name'] != only:
                continue
            if t['name'] in have:
                print(f"{t['name']:28} already there ({have[t['name']].get('status')})")
                continue
            body = {k: t[k] for k in ('name', 'category', 'language', 'components')}
            r = call('POST', BASE, body)
            print(f"{t['name']:28} {r.get('status') or r}")
        return
    if cmd == 'webhook':
        # Tells 360dialog where to send replies, so a "yes" or a STOP reaches
        # the site. Asks for WA_SECRET (the value saved in Vercel) privately.
        if PROVIDER == 'meta':
            sys.exit('For Meta direct, set the webhook in the Meta app dashboard instead.')
        import getpass
        import urllib.parse
        secret = os.environ.get('WA_SECRET', '').strip() or getpass.getpass('Paste your WA_SECRET (the one saved in Vercel), then press Enter: ').strip()
        if not secret:
            sys.exit('No secret given, so nothing was changed.')
        url = 'https://alevelaccelerators.com/api/wa-inbound/?token=' + urllib.parse.quote(secret, safe='')
        r = call('POST', 'https://waba-v2.360dialog.io/v1/configs/webhook', {'url': url})
        if r.get('error'):
            print(f"360dialog refused it ({r['error']}): {r.get('detail', '')}")
        else:
            print('Done: 360dialog will now send replies to the site.')
        return
    sys.exit(__doc__)


if __name__ == '__main__':
    main()
