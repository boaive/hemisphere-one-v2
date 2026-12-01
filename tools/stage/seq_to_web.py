"""
Convert a rendered scroll sequence (renders/stage/seq/<product>/f_0001.jpg ...) into web frames for the home showcase:
public/home/seq/<product>/0001.webp ... (1280 x 720, used on phones too; loaded per chapter as it nears).

  python tools/stage/seq_to_web.py rtarium [h1 formwork premix admix]
"""
import glob, os, sys
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
for p in sys.argv[1:]:
    src = sorted(glob.glob(os.path.join(ROOT, 'renders', 'stage', 'seq', p, 'f_*.jpg')))
    if not src:
        print(p, 'no frames'); continue
    out = os.path.join(ROOT, 'public', 'home', 'seq', p); os.makedirs(out, exist_ok=True)
    total = 0
    for i, f in enumerate(src, 1):
        im = Image.open(f).convert('RGB')
        a = os.path.join(out, f'{i:04d}.webp'); im.resize((1280, 720), Image.LANCZOS).save(a, 'WEBP', quality=70, method=5)
        total += os.path.getsize(a)
    print(p, len(src), 'frames,', total // 1024, 'KB desktop')
