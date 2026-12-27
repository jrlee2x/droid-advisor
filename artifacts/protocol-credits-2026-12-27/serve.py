from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parents[2]/'rebirth-chart-site')
class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        target = super().translate_path(path)
        return target+'.html' if os.path.isfile(target+'.html') else target
    def log_message(self,*args):
        pass
ThreadingHTTPServer.request_queue_size=128
ThreadingHTTPServer(('127.0.0.1',8927),Handler).serve_forever()