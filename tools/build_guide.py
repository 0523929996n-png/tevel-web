#!/usr/bin/env python3
"""Turns the provider's huge XMLTV guide into small files the iPhone can load.

usage: build_guide.py <guide.xml.gz> [...]      (run from the repository root)

guide/ch/<id>.json   everything known for one channel: [[start, minutes, title, description], ...]
guide/now/<cc>.json  what is on during the coming hours, per country: {id: [[start, minutes, title], ...]}
Times are minutes since 1970 (UTC). Programmes already published are kept for 8 days,
because the provider drops them from its guide sooner than it drops the recordings.
"""
import gzip, json, os, re, sys, time
from datetime import datetime, timezone
from xml.etree import ElementTree

PAST, AHEAD = 8 * 1440, 36 * 60      # minutes kept in the channel files
NOW_BACK, NOW_AHEAD = 60, 20 * 60    # minutes kept in the "now" files
now = int(time.time() // 60)


def minutes(s):
    m = re.match(r'(\d{12})(\d\d)?\s*([+-])?(\d\d)?(\d\d)?', s or '')
    if not m:
        return None
    t = int(datetime.strptime(m[1], '%Y%m%d%H%M').replace(tzinfo=timezone.utc).timestamp() // 60)
    offset = int(m[4] or 0) * 60 + int(m[5] or 0)
    return t + offset if m[3] == '-' else t - offset


def short(s, n):
    s = re.sub(r'\s+', ' ', s or '').strip()
    return s if len(s) <= n else s[:n].rsplit(' ', 1)[0] + '…'


def read(path, wanted):
    out = {}
    with gzip.open(path) as f:
        events = ElementTree.iterparse(f, events=('start', 'end'))
        root = next(events)[1]
        for event, e in events:
            if event != 'end' or e.tag not in ('programme', 'channel'):
                continue
            c = e.get('channel')
            if e.tag == 'programme' and c in wanted:
                a, b, title = minutes(e.get('start')), minutes(e.get('stop')), short(e.findtext('title'), 120)
                if a and b and title and 0 < b - a <= 1440 and b > now - PAST and a < now + AHEAD:
                    out.setdefault(c, []).append([a, b - a, title, short(e.findtext('desc'), 700)])
            root.clear()
    return out


def merge(old, new):
    """The newer guide decides for the whole stretch it covers; the older one fills in around it."""
    new = sorted(new)
    if new:
        first, last = new[0][0], new[-1][0] + new[-1][1]
        old = [p for p in old if p[0] + p[1] <= first or p[0] >= last]
    out = []
    for p in sorted(old + new):
        if p[0] + p[1] <= now - PAST or (out and p[0] == out[-1][0]):
            continue
        if out and out[-1][0] + out[-1][1] > p[0]:
            out[-1][1] = p[0] - out[-1][0]
        out.append(p)
    return out


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + '.tmp', 'w', encoding='utf8') as f:
        # One programme a line, so that git stores only what changed from one update to the next.
        if isinstance(data, list):
            f.write('[' + ',\n'.join(json.dumps(p, ensure_ascii=False, separators=(',', ':')) for p in data) + ']\n')
        else:
            json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    os.replace(path + '.tmp', path)


def main(sources):
    with open('tools/channels.json') as f:
        countries = json.load(f)
    wanted = {c for ids in countries.values() for c in ids}
    guide = {}
    for c in wanted:
        try:
            with open(f'guide/ch/{c}.json', encoding='utf8') as f:
                guide[c] = json.load(f)
        except FileNotFoundError:
            guide[c] = []
    for s in sources:
        fresh = read(s, wanted)
        if len(fresh) < len(wanted) / 3:
            sys.exit(f'only {len(fresh)} known channels in the guide: keeping the previous one')
        for c in wanted:
            guide[c] = merge(guide[c], fresh.get(c, []))
    for c, l in guide.items():
        if l:
            write(f'guide/ch/{c}.json', l)
    for cc, ids in countries.items():
        write(f'guide/now/{cc}.json', {c: x for c in ids if (x := [p[:3] for p in guide[c] if p[0] + p[1] > now - NOW_BACK and p[0] < now + NOW_AHEAD])})
    print(sum(map(bool, guide.values())), 'channels,', sum(map(len, guide.values())), 'programmes')


if __name__ == '__main__':
    main(sys.argv[1:])
