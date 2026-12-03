"""Render the original two-gripper handoff fixtures with Three.js, Chrome and FFmpeg.

Install websocket-client and Pillow. Run with --three pointing to an installed
three@0.180.0 package; see ../provenance.txt for the full command.
"""
import argparse
import base64
import csv
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import urlopen

from PIL import Image


ROOT = Path(__file__).resolve().parent
HTML = b"""<!doctype html><meta charset="utf-8"><title>Episode Diff fixture renderer</title>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<canvas id="view"></canvas><script type="module">
import {createScene, fps, schedule} from './scene.mjs';
try {
  const draw = createScene(view, 1120, 630);
  window.frame = (run, index) => {
    const row = draw(run,index);
    return {row, image: view.toDataURL('image/jpeg',0.92).split(',')[1]};
  };
  window.info = {fps, counts: Object.fromEntries(['a','b'].map(k => [k,Math.round(fps*schedule(k).end)+1]))};
} catch (err) { window.failure = String(err); }
</script>"""
FIELDS = ['t_s','left_x_m','left_y_m','left_z_m','right_x_m','right_y_m',
          'right_z_m','left_jaw','right_jaw','event']


class LocalFiles(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.split('?')[0] == '/':
            data = HTML
        elif self.path == '/scene.mjs':
            data = (ROOT / 'scene.mjs').read_bytes()
        elif self.path.startswith('/three/'):
            base = self.server.three
            file = (base / self.path.removeprefix('/three/')).resolve()
            if not file.is_relative_to(base) or not file.is_file():
                self.send_error(404)
                return
            data = file.read_bytes()
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type','text/html' if self.path == '/' else 'text/javascript')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


class Browser:
    def __init__(self, chrome, profile, url):
        import websocket

        hidden = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
        self.process = subprocess.Popen(
            [chrome,'--headless=new','--disable-background-networking','--disable-extensions',
             '--no-first-run','--use-gl=angle','--use-angle=default','--enable-unsafe-swiftshader',
             '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0',
             f'--user-data-dir={profile}',url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            creationflags=hidden)
        self.socket = None
        try:
            active_port = Path(profile) / 'DevToolsActivePort'
            deadline = time.monotonic() + 60
            while not active_port.exists() and time.monotonic() < deadline:
                if self.process.poll() is not None:
                    raise RuntimeError('Chrome stopped before opening the renderer')
                time.sleep(.12)
            port = active_port.read_text().splitlines()[0]
            with urlopen(f'http://127.0.0.1:{port}/json/list', timeout=10) as res:
                tabs = json.load(res)
            self.socket = websocket.create_connection(
                next(t['webSocketDebuggerUrl'] for t in tabs if t.get('type') == 'page'),
                suppress_origin=True, timeout=90)
            self.count = 0
            while time.monotonic() < deadline:
                info = self.eval('window.info || window.failure || null')
                if isinstance(info, dict):
                    self.info = info
                    return
                if info:
                    raise RuntimeError(info)
                time.sleep(.1)
            raise TimeoutError('Renderer failed to initialize')
        except BaseException:
            self.close()
            raise

    def eval(self, expr):
        self.count += 1
        self.socket.send(json.dumps({'id':self.count,'method':'Runtime.evaluate',
                         'params':{'expression':expr,'returnByValue':True}}))
        while True:
            reply = json.loads(self.socket.recv())
            if reply.get('id') != self.count:
                continue
            result = reply['result']
            if 'exceptionDetails' in result:
                raise RuntimeError(result['exceptionDetails'])
            return result['result'].get('value')

    def close(self):
        if self.socket:
            self.socket.close()
        self.process.terminate()
        try:
            self.process.wait(timeout=8)
        except subprocess.TimeoutExpired:
            self.process.kill()


def write_peak_poster(folder, run):
    # The default right-tip comparison peaks at these zero-based video frames.
    frame = {'a': 179, 'b': 197}[run]
    result = subprocess.run([
        'ffmpeg', '-v', 'error', '-i', str(folder/f'{run}.mp4'),
        '-vf', f'select=eq(n\\,{frame})', '-frames:v', '1',
        '-f', 'image2pipe', '-c:v', 'png', '-',
    ], check=True, capture_output=True)
    with Image.open(io.BytesIO(result.stdout)) as image:
        image.thumbnail((840, 473), Image.Resampling.LANCZOS)
        image.save(folder/f'{run}-peak.webp', 'WEBP', quality=82, method=6)


def render(browser, run, out, still):
    start = time.monotonic()
    if still is not None:
        data = browser.eval(f'frame("{run}",{still})')
        (out/f'{run}-frame-{still}.jpg').write_bytes(base64.b64decode(data['image']))
        print(f'{run} frame {still}: {data["row"]}',flush=True)
        return
    fps = browser.info['fps']
    with tempfile.TemporaryDirectory(dir=out) as work:
        base = Path(work)
        cmd = ['ffmpeg','-v','error','-y','-f','image2pipe','-c:v','mjpeg','-framerate',str(fps),
               '-i','pipe:0','-an','-c:v','libx264','-threads','3','-preset','fast','-crf','20',
               '-g',str(fps),'-pix_fmt','yuv420p','-movflags','+faststart',str(base/f'{run}.mp4')]
        process = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        try:
            with (base/f'{run}.csv').open('w', newline='',encoding='utf8') as track:
                writer = csv.writer(track,lineterminator='\n')
                writer.writerow(FIELDS)
                total = browser.info['counts'][run]
                for i in range(total):
                    data = browser.eval(f'frame("{run}",{i})')
                    row = data['row']
                    values = [row['t'],*row['left'],*row['right'],row['leftJaw'],row['rightJaw']]
                    writer.writerow([f'{v:.9f}' for v in values]+[row['event']])
                    frame = base64.b64decode(data['image'])
                    if i == 0:
                        with Image.open(io.BytesIO(frame)) as image:
                            image.save(base/f'{run}.jpg',format='JPEG',quality=89,optimize=True)
                    process.stdin.write(frame)
                    if i % 60 == 0:
                        print(f'{run}: {i}/{total}, {time.monotonic()-start:.1f}s', flush=True)
            process.stdin.close()
            if process.wait() != 0:
                raise RuntimeError('FFmpeg failed to encode the recording')
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()
        for ext in ['jpg','csv','mp4']:
            os.replace(base/f'{run}.{ext}',out/f'{run}.{ext}')
        write_peak_poster(out, run)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--three', required=True, type=Path)
    p.add_argument('--chrome', required=True)
    p.add_argument('--out', default=ROOT.parent, type=Path)
    p.add_argument('--still',type=int)
    p.add_argument('--runs',nargs='+',choices=['a','b'],default=['a','b'])
    args=p.parse_args()
    three = args.three.resolve()
    if not (three/'build'/'three.module.js').is_file():
        p.error('--three must point to a Three.js package')
    if not shutil.which('ffmpeg') and args.still is None:
        p.error('FFmpeg must be installed')
    args.out.mkdir(parents=True,exist_ok=True)
    server=ThreadingHTTPServer(('127.0.0.1',0),LocalFiles)
    server.three = three
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
            app=Browser(args.chrome,profile,f'http://127.0.0.1:{server.server_port}/')
            try:
                for run in args.runs:
                    render(app,run,args.out,args.still)
            finally:
                app.close()
    finally:
        server.shutdown()


if __name__=='__main__':
    main()
