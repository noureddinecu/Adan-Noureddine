#!/usr/bin/env python3
"""Watch a video from a link (Instagram, TikTok, YouTube…) or a file: download it (yt-dlp), then cut it into
contact sheets (frames with their time) that can be looked at, + the caption / title.
usage: python3 tools/video/watch.py <url|file> <out_dir> [--every=1.0] [--cols=4] [--rows=3]"""
import json, os, subprocess, sys
from PIL import Image, ImageDraw

def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
    src, out = args[0], args[1]
    every, cols, rows = float(opt.get('every', 1.0)), int(opt.get('cols', 4)), int(opt.get('rows', 3))
    os.makedirs(out, exist_ok=True)
    video = src
    if '://' in src:
        subprocess.run(['yt-dlp', '-q', '--no-warnings', '--write-info-json', '-o', os.path.join(out, 'video.%(ext)s'), src], check=True)
        video = next(os.path.join(out, f) for f in os.listdir(out) if f.startswith('video.') and not f.endswith('.json'))
        info = json.load(open(os.path.join(out, 'video.info.json')))
        print('TITLE:', info.get('title')); print('BY:', info.get('uploader')); print('TEXT:', (info.get('description') or '')[:1500])
    dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video], capture_output=True, text=True).stdout.strip() or 0)
    print('DURATION: %.1f s' % dur)
    fdir = os.path.join(out, 'frames'); os.makedirs(fdir, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video, '-vf', f'fps=1/{every},scale=360:-2', os.path.join(fdir, 'f%04d.jpg')], check=True)
    frames = sorted(os.listdir(fdir)); per = cols * rows; sheets = []
    for s in range(0, len(frames), per):
        ims = [Image.open(os.path.join(fdir, f)) for f in frames[s:s + per]]
        w, h = ims[0].size; sheet = Image.new('RGB', (cols * w, ((len(ims) + cols - 1) // cols) * h), (0, 0, 0))
        for i, im in enumerate(ims):
            x, y = (i % cols) * w, (i // cols) * h; sheet.paste(im, (x, y))
            d = ImageDraw.Draw(sheet); t = (s + i) * every
            d.rectangle((x, y, x + 74, y + 26), fill=(0, 0, 0)); d.text((x + 6, y + 6), f'{int(t // 60)}:{t % 60:04.1f}', fill=(255, 255, 0))
        p = os.path.join(out, f'sheet{len(sheets) + 1:02d}.jpg'); sheet.save(p, quality=85); sheets.append(p)
    # audio: is there sound / speech? (loudness per second)
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', video, '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
    mv = [l.split(':', 1)[1].strip() for l in r.splitlines() if 'mean_volume' in l]
    print('AUDIO mean volume:', mv[0] if mv else 'no audio')
    print('SHEETS:', *sheets, sep='\n  ')

if __name__ == '__main__':
    main()
