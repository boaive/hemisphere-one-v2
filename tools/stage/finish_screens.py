"""
Finish the screen films: crossfade the rendered tail into the head (a seamless loop), then grade and encode for the web.
  python tools/stage/finish_screens.py h1 formwork premix admix
Reads renders/stage/screens_film/<film>/f_####.jpg (N + 30 frames), writes public/home/screens/<film>.mp4.
"""
import glob, os, shutil, subprocess, sys, tempfile
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TAIL = 30
for film in sys.argv[1:]:
    src = sorted(glob.glob(os.path.join(ROOT, 'renders', 'stage', 'screens_film', film, 'f_*.jpg')))
    if len(src) <= TAIL: print(film, 'not rendered'); continue
    n = len(src) - TAIL
    tmp = tempfile.mkdtemp()
    for i in range(n):
        out = os.path.join(tmp, f'{i:04d}.jpg')
        if i < TAIL:   # the tail fades into the head, so the last frame flows into the first
            a = Image.open(src[n + i]).convert('RGB'); b = Image.open(src[i]).convert('RGB')
            Image.blend(a, b, (i + 1) / (TAIL + 1)).save(out, quality=95)
        else:
            shutil.copy(src[i], out)
    dst = os.path.join(ROOT, 'public', 'home', 'screens'); os.makedirs(dst, exist_ok=True)
    vf = 'eq=contrast=1.06:saturation=1.04,vignette=PI/4.6,noise=alls=5:allf=t,format=yuv420p'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', '30', '-i', os.path.join(tmp, '%04d.jpg'), '-vf', vf,
                    '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-movflags', '+faststart', '-an', os.path.join(dst, f'{film}.mp4')], check=True)
    shutil.rmtree(tmp)
    print(film, n, 'frames ->', round(os.path.getsize(os.path.join(dst, f'{film}.mp4')) / 1048576, 1), 'MB')
