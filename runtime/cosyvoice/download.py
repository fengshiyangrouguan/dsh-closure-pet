import hashlib, json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

REV = '6e3aa301f53582fa2de88625f89a29cb80d0fba1'
BASE = 'https://modelscope.cn/api/v1/models/iic/CosyVoice2-0.5B/repo?'
root = Path(sys.prefix).parent
files = json.loads(Path(__file__).with_name('model-lock.json').read_text())


def fetch(item):
    name = item['Path']
    target = root / 'models' / 'CosyVoice2-0.5B' / name
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = root / 'cache' / (target.name + '.part')
    if not target.exists() and (not tmp.exists() or tmp.stat().st_size != item['Size']):
        url = BASE + urlencode(dict(Revision=REV, FilePath=name))
        subprocess.run(['curl.exe', '-fsSL', '--retry', '2', '--max-time', '900', '-C', '-', '-o', str(tmp), url], check=True)
    src = target if target.exists() else tmp
    h = hashlib.sha256()
    with src.open('rb') as f:
        for chunk in iter(lambda: f.read(1024*1024), b''):
            h.update(chunk)
    if src.stat().st_size != item['Size'] or h.hexdigest() != item['Sha256']:
        raise ValueError('Invalid model file: ' + name)
    if src == tmp:
        tmp.replace(target)
    print('verified', name, flush=True)


with ThreadPoolExecutor(4) as pool:
    list(pool.map(fetch, files))
