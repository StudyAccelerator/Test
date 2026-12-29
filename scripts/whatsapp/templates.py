#!/usr/bin/env python3
"""Submit and check the WhatsApp templates in content/whatsapp/templates.json.

  python3 scripts/whatsapp/templates.py status            # what Meta has, and each status
  python3 scripts/whatsapp/templates.py submit            # submit any template not yet there
  python3 scripts/whatsapp/templates.py submit --only call_booked_parent
  python3 scripts/whatsapp/templates.py diagnose          # show exactly what 360dialog answers (never prints the key)
  python3 scripts/whatsapp/templates.py check             # secret, replies address, approvals, and the Zoom address onto the clipboard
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
import urllib.parse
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


def health():
    """What Meta says about the number, the WhatsApp account and the business, in full."""
    r = call('GET', 'https://waba-v2.360dialog.io/health_status')
    if r.get('error'):
        print(f"Could not read the account health ({r['error']}): {r.get('detail', '')}")
        return
    h = r.get('health_status') or {}
    print(f"\nAccount health: sending is {h.get('can_send_message')}")
    for e in h.get('entities') or []:
        print(f"  {e.get('entity_type'):13} {e.get('can_send_message')}")
        for err in e.get('errors') or []:
            print(f"      problem {err.get('error_code')}: {err.get('error_description')}")
            if err.get('possible_solution'):
                print(f"      fix: {err.get('possible_solution')}")
        for info in e.get('additional_info') or []:
            print(f"      note: {info}")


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
        refused = 0
        for t in SPEC:
            if only and t['name'] != only:
                continue
            if t['name'] in have:
                print(f"{t['name']:28} already there ({have[t['name']].get('status')})")
                continue
            body = {k: t[k] for k in ('name', 'category', 'language', 'components')}
            r = call('POST', BASE, body)
            print(f"{t['name']:28} {r.get('status') or r}")
            # Ten refusals in a row means something is wrong with the whole
            # request, so stop rather than repeat it for every template.
            refused = refused + 1 if r.get('error') else 0
            if refused == 10 and not only:
                print('Stopped after ten refusals in a row.')
                break
        health()
        return
    if cmd == 'diagnose':
        # Shows exactly what 360dialog answers, without ever printing the key
        # (29 December 2026, after every submit came back as a bare 400).
        def raw(method, url, body=None, extra=None):
            req = urllib.request.Request(url, method=method, headers={**HEAD, 'Content-Type': 'application/json', **(extra or {})},
                                         data=json.dumps(body).encode() if body is not None else None)
            try:
                with urllib.request.urlopen(req, timeout=30) as r:
                    code, text, heads = r.status, r.read().decode(errors='replace'), dict(r.headers)
            except urllib.error.HTTPError as e:
                code, text, heads = e.code, e.read().decode(errors='replace'), dict(e.headers)
            except Exception as e:
                code, text, heads = 'no answer', f'{type(e).__name__}: {e}', {}
            text = text.replace(KEY, '<key hidden>')
            return code, text, heads

        print(f'Key: {len(KEY)} characters, starts with a {"letter" if KEY[:1].isalpha() else "non-letter"}, '
              f'{"has" if any(c.isspace() for c in KEY) else "no"} spaces inside, '
              f'{"all plain characters" if KEY.isascii() and KEY.isprintable() else "HAS UNUSUAL CHARACTERS"}')
        code, text, _ = raw('GET', BASE + '?limit=20')
        print(f'\n1. List templates: {code}')
        try:
            if code != 200:
                raise ValueError
            items = json.loads(text).get('waba_templates') or []
            print(f'   {len(items)} on the account: ' + ', '.join(f"{t.get('name')} ({t.get('status')})" for t in items[:20]))
        except Exception:
            print('   ' + text[:600])
        for label, url in (('2. Replies address', 'https://waba-v2.360dialog.io/v1/configs/webhook'),
                           ):
            code, text, _ = raw('GET', url)
            if 'webhook' in url and code == 200:
                text = 'set' if '"url": "h' in text or '"url":"h' in text else text[:200]
            print(f'\n{label}: {code}\n   {text[:700]}')
        health()
        if 'call_remind_15' in existing():
            print('\n3. call_remind_15 is already with Meta, so no test submission was needed.')
            return
        t = next(x for x in SPEC if x['name'] == 'call_remind_15')
        body = {k: t[k] for k in ('name', 'category', 'language', 'components')}
        print('\n3. Sending one message to Meta (call_remind_15):')
        code, text, heads = raw('POST', BASE, body)
        print(f'   plain attempt: {code}\n   {text[:1500]}')
        print('   answered by: ' + ', '.join(f'{k}={v}' for k, v in heads.items() if k.lower() in ('server', 'content-type', 'via', 'cf-ray', 'x-request-id')))
        if code != 200 and code != 201:
            code, text, heads = raw('POST', BASE, body, {'User-Agent': 'curl/8.7.1', 'Accept': '*/*'})
            print(f'   second attempt, sent the way their own examples do: {code}\n   {text[:1500]}')
        return
    if cmd == 'check':
        # One command for "where are we": is the secret the one Vercel holds,
        # is 360dialog pointed at the site, what has Meta approved, and the
        # Zoom bookings address put on the clipboard (never shown on screen).
        import getpass
        import subprocess
        secret = os.environ.get('WA_SECRET', '').strip() or getpass.getpass('Paste your WA_SECRET, then press Enter: ').strip()
        if not secret:
            sys.exit('No secret given, so nothing was checked.')
        token = urllib.parse.quote(secret, safe='')
        inbound = 'https://alevelaccelerators.com/api/wa-inbound/?token=' + token
        try:
            req = urllib.request.Request(inbound, method='POST', data=b'{}', headers={'Content-Type': 'application/json'})
            with urllib.request.urlopen(req, timeout=30) as r:
                site = r.status
        except urllib.error.HTTPError as e:
            site = e.code
        match = site == 200
        print('\n1. Secret: ' + ('matches the one saved in Vercel.' if match else
              f'does NOT match the one saved in Vercel (the site answered {site}).'))
        hook = call('GET', 'https://waba-v2.360dialog.io/v1/configs/webhook')
        if hook.get('error'):
            print(f"2. Replies address: could not read it ({hook['error']}).")
        elif hook.get('url') == inbound:
            print('2. Replies address: 360dialog is pointed at the site with this same secret.')
        elif hook.get('url'):
            print('2. Replies address: 360dialog has an address saved, but NOT the one this secret makes. Run "webhook" again.')
        else:
            print('2. Replies address: nothing saved at 360dialog yet. Run "webhook".')
        have = existing()
        counts = {}
        for t in SPEC:
            st = (have.get(t['name']) or {}).get('status', 'NOT SUBMITTED')
            counts[st] = counts.get(st, 0) + 1
        print('3. Messages with Meta: ' + ', '.join(f'{n} {st}' for st, n in sorted(counts.items())))
        for t in SPEC:
            h = have.get(t['name']) or {}
            if h.get('status', 'NOT SUBMITTED').lower() not in ('approved', 'pending', 'submitted'):
                print(f"      {t['name']:28} {h.get('status', 'NOT SUBMITTED')} {h.get('rejected_reason') or ''}")
        if match:
            subprocess.run(['pbcopy'], input=('https://alevelaccelerators.com/api/zoom-booking/?token=' + token).encode(), check=False)
            print('4. Zoom: the bookings address is now on your clipboard (not shown here). Paste it into Zoom with Cmd+V.')
        else:
            print('4. Zoom: nothing copied, because the secret has to match first.')
        return
    if cmd == 'webhook':
        # Tells 360dialog where to send replies, so a "yes" or a STOP reaches
        # the site. Asks for WA_SECRET (the value saved in Vercel) privately.
        if PROVIDER == 'meta':
            sys.exit('For Meta direct, set the webhook in the Meta app dashboard instead.')
        import getpass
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
