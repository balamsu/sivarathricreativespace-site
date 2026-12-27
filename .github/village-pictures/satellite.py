"""Finds the newest clear Sentinel-2 picture of the village and saves a small copy for the page.

Free and open Copernicus data, read from the public "sentinel-cogs" store. No key, no account.
  python3 satellite.py <village-info.js or place.json> <folder for pictures>
Needs: pip install rasterio pillow
Writes  <date>.jpg  and  pictures.json (newest first). Keeps the same pictures when there is no newer clear one.
"""
import concurrent.futures as cf, os, datetime as dt, json, math, pathlib, re, sys, urllib.request
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_TIMEOUT='30', GDAL_HTTP_MAX_RETRY='2', GDAL_HTTP_RETRY_DELAY='2')
import numpy as np, rasterio
from PIL import Image
from rasterio.warp import transform
from rasterio.windows import from_bounds

STORE = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/'
HALF = 2000            # metres from the middle to the edge
CLOUD_ALL = 0.18       # most cloud, shadow or missing picture allowed in the whole frame
CLOUD_NEAR = 0.03      # the same, within 600 m of the village
KEEP = 9               # pictures kept: the newest, and older ones about a month apart
BAD = [0, 1, 3, 8, 9, 10]   # the picture's own marks for no data, faulty, cloud shadow and cloud

text = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8')
info = json.loads(re.sub(r'^.*?window\.VILLAGE_INFO\s*=\s*', '', text, count=1, flags=re.S).rstrip().rstrip(';'))
out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
index = out / 'pictures.json'
have = json.loads(index.read_text()) if index.exists() else []
sat = info['satellite']; tile = sat['tile']; zone, band, sq = re.match(r'(\d+)([A-Z])([A-Z]{2})', tile).groups()
(x,), (y,) = transform('EPSG:4326', f'EPSG:{(32600 if band >= "N" else 32700) + int(zone)}', [info['lon']], [info['lat']])

def scenes(month):
    url = f'{STORE}?list-type=2&prefix=sentinel-s2-l2a-cogs/{int(zone)}/{band}/{sq}/{month.year}/{month.month}/&delimiter=/'
    xml = urllib.request.urlopen(url, timeout=30).read().decode()
    return [(m[1], f'{STORE}sentinel-s2-l2a-cogs/{int(zone)}/{band}/{sq}/{month.year}/{month.month}/{m[0]}/') for m in set(re.findall(rf'(S2[A-Z]_{tile}_(\d{{8}})_\d_L2A)/', xml))]

def window(r, half): return from_bounds(x - half, y - half, x + half, y + half, r.transform)

def clear(scene):
    try:
        with rasterio.open(scene[1] + 'SCL.tif') as r:
            whole = np.isin(r.read(1, window=window(r, HALF)), BAD).mean(); near = np.isin(r.read(1, window=window(r, 600)), BAD).mean()
        return whole <= CLOUD_ALL and near <= CLOUD_NEAR
    except Exception as e:
        print('skipped', scene[0], e); return False

def save(scene):
    with rasterio.open(scene[1] + 'TCI.tif') as r: a = np.moveaxis(r.read(window=window(r, HALF)), 0, 2).astype(float)
    bright = a.max(2) > 235                                   # clouds are left out when the light is evened
    lo, hi = np.percentile(a[~bright], [0.5, 99.5]); a = np.clip((a - lo) / max(hi - lo, 1), 0, 1) ** 0.8 * 255
    Image.fromarray(a.astype('uint8')).resize((800, 800), Image.LANCZOS).save(out / f'{scene[0]}.jpg', quality=66, optimize=True, progressive=True)

months = int(sys.argv[3]) if len(sys.argv) > 3 else 2
first = dt.date.today().replace(day=1); wanted = []
for _ in range(months): wanted.append(first); first = (first - dt.timedelta(days=1)).replace(day=1)
known = {p['date'].replace('-', '') for p in have}
with cf.ThreadPoolExecutor(12) as pool:
    found = {d: (d, u) for part in pool.map(scenes, wanted) for d, u in part if d not in known}
    todo = list(found.values()); good = [s for s, ok in zip(todo, pool.map(clear, todo)) if ok]
dates = sorted(known | {s[0] for s in good}, reverse=True); keep = dates[:1]
for d in dates[1:]:
    a, b = (dt.datetime.strptime(v, '%Y%m%d') for v in (keep[-1], d))
    if (a - b).days >= 25 and len(keep) < KEEP: keep.append(d)
for s in good:
    if s[0] in keep: save(s)
for f in out.glob('*.jpg'):
    if re.fullmatch(r'\d{8}', f.stem) and f.stem not in keep: f.unlink()
index.write_text(json.dumps([{'date': f'{d[:4]}-{d[4:6]}-{d[6:]}', 'file': d + '.jpg'} for d in keep], indent=1) + '\n')
print('newest', keep[0] if keep else 'none', '| kept', len(keep))
