#!/usr/bin/env python3
"""
Weather Clock — 配对中转服务器
功能：门禁屏生成 QR 码 → 手机扫码 → 手机上输令牌 → 门禁屏获取

用法：python3 pair-server.py [端口号]
默认端口：8768
"""

import http.server
import json
import random
import re
import time
import urllib.parse
import socket
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8768

# 存储配对码 -> {code, token, created_at, paired}
pairs = {}

# 定期清理过期配对码（5分钟超时）
CLEANUP_INTERVAL = 60  # 每60秒清理一次
last_cleanup = time.time()

def cleanup_expired():
    global last_cleanup
    now = time.time()
    if now - last_cleanup < CLEANUP_INTERVAL:
        return
    last_cleanup = now
    expired = [k for k, v in pairs.items() if now - v['created_at'] > 300]
    for k in expired:
        del pairs[k]

def generate_code():
    """生成4位配对码（字母+数字，排除易混淆字符）"""
    chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    while True:
        code = ''.join(random.choices(chars, k=4))
        if code not in pairs:
            return code

def get_local_ip():
    """获取本机局域网 IP"""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('192.168.100.1', 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except:
        return '127.0.0.1'

def render_pair_page(code, pair_url, message=''):
    """手机端配对页面 HTML"""
    return f'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<title>天气时钟 - 配对配置</title>
<style>
* {{ margin: 0; padding: 0; box-sizing: border-box; }}
body {{
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: #0f1117;
    color: #e1e4ed;
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
}}
.container {{
    width: 100%;
    max-width: 400px;
    background: #1a1d27;
    border: 1px solid #2a2d3a;
    border-radius: 16px;
    padding: 28px 24px;
    box-shadow: 0 8px 32px rgba(0,0,0,.4);
}}
h1 {{
    font-size: 18px;
    font-weight: 600;
    margin-bottom: 8px;
    text-align: center;
}}
.subtitle {{
    font-size: 13px;
    color: #8b8fa5;
    text-align: center;
    margin-bottom: 24px;
}}
.code-box {{
    text-align: center;
    font-size: 36px;
    font-weight: 700;
    letter-spacing: 8px;
    color: #36a2eb;
    background: rgba(54,162,235,.1);
    border: 1px solid rgba(54,162,235,.3);
    border-radius: 12px;
    padding: 16px;
    margin-bottom: 24px;
}}
label {{
    font-size: 13px;
    color: #8b8fa5;
    display: block;
    margin-bottom: 6px;
}}
input {{
    width: 100%;
    padding: 12px 14px;
    background: #0f1117;
    border: 1px solid #2a2d3a;
    border-radius: 8px;
    color: #e1e4ed;
    font-size: 14px;
    font-family: monospace;
    margin-bottom: 16px;
    outline: none;
}}
input:focus {{
    border-color: #36a2eb;
}}
.btn {{
    width: 100%;
    padding: 12px;
    background: #36a2eb;
    color: #fff;
    border: none;
    border-radius: 8px;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
    transition: background .2s;
}}
.btn:hover {{ background: #2b8fd6; }}
.btn:disabled {{
    background: #2a2d3a;
    cursor: not-allowed;
}}
.msg {{
    margin-top: 12px;
    padding: 10px;
    border-radius: 8px;
    font-size: 13px;
    text-align: center;
}}
.msg-ok {{ background: rgba(0,227,150,.15); color: #00e396; }}
.msg-err {{ background: rgba(239,68,68,.15); color: #ef4444; }}
.steps {{
    margin-top: 20px;
    font-size: 12px;
    color: #6b6f85;
    line-height: 1.8;
    padding: 12px;
    background: #0f1117;
    border-radius: 8px;
}}
.steps strong {{ color: #8b8fa5; }}
</style>
</head>
<body>
<div class="container">
    <h1>📋 天气时钟配对</h1>
    <p class="subtitle">请将 HA 令牌提交到门禁屏</p>

    <div class="code-box">{code}</div>

    <form method="post" action="/pair/{code}" id="pair-form">
        <label for="ha-url">HA 服务器地址</label>
        <input type="text" id="ha-url" name="ha_url" placeholder="http://192.168.100.5:8123" required>

        <label for="ha-token">长期访问令牌</label>
        <input type="text" id="ha-token" name="ha_token" placeholder="从 HA App 复制令牌" required autocomplete="off">

        <button type="submit" class="btn" id="submit-btn">✅ 发送到门禁屏</button>
    </form>

    {"<div class='msg msg-ok'>✅ " + message + "</div>" if message else ""}

    <div class="steps">
        <strong>如何获取令牌？</strong><br>
        1. 打开 HA App → 侧边栏 → 点击你的用户名<br>
        2. 进入「安全」→「长期访问令牌」<br>
        3. 创建新令牌 → 复制<br>
        4. 粘贴到上方输入框 → 提交
    </div>
</div>
</body>
</html>'''

class PairHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass  # 不输出访问日志

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        params = urllib.parse.parse_qs(parsed.query)

        cleanup_expired()

        if path == '/api/pair/create':
            # 创建配对码
            code = generate_code()
            local_ip = get_local_ip()
            pair_url = f'http://{local_ip}:{PORT}/pair/{code}'
            pairs[code] = {
                'code': code,
                'token': None,
                'ha_url': None,
                'created_at': time.time(),
            }
            self.send_json({
                'code': code,
                'url': pair_url,
                'pair_url': pair_url,
            })

        elif path.startswith('/api/pair/') and path.endswith('/status'):
            # 查询配对状态
            code = path.split('/')[3]
            if code not in pairs:
                self.send_json({'error': '配对码不存在或已过期'}, 404)
                return
            entry = pairs[code]
            now = time.time()
            if now - entry['created_at'] > 300:
                del pairs[code]
                self.send_json({'error': '配对码已过期'}, 408)
                return
            if entry['token']:
                self.send_json({
                    'paired': True,
                    'token': entry['token'],
                    'ha_url': entry['ha_url'],
                })
            else:
                self.send_json({'paired': False})

        elif path.startswith('/pair/'):
            # 手机配对页面
            code = path.split('/')[2]
            if code not in pairs:
                self.send_html('<h2 style="color:#ef4444;text-align:center;padding:40px">❌ 配对码无效或已过期，请重新扫码</h2>')
                return
            now = time.time()
            if now - pairs[code]['created_at'] > 300:
                del pairs[code]
                self.send_html('<h2 style="color:#ef4444;text-align:center;padding:40px">⏰ 配对码已过期（5分钟），请重新扫码</h2>')
                return
            local_ip = get_local_ip()
            pair_url = f'http://{local_ip}:{PORT}/pair/{code}'
            self.send_html(render_pair_page(code, pair_url))

        elif path == '/api/health':
            self.send_json({'ok': True, 'pairs': len(pairs)})

        # =========================================
        # Firebase 兼容 REST API（用于本地测试 Firebase 模式）
        # =========================================
        elif path == '/api/firebase/pairs.json':
            # GET /pairs.json — 列出所有配对（Firebase 兼容）
            result = {}
            now = time.time()
            for code, entry in list(pairs.items()):
                if now - entry['created_at'] > 300:
                    del pairs[code]
                else:
                    result[code] = {
                        'token': entry['token'],
                        'ha_url': entry['ha_url'],
                        'created_at': entry['created_at'],
                    }
            self.send_json(result)

        elif re.match(r'^/api/firebase/pairs/[^/]+\.json$', path):
            # GET /pairs/:code.json — 读取单个配对
            code = path.split('/')[4].replace('.json', '')
            if code not in pairs:
                self.send_json(None, 200)
                return
            entry = pairs[code]
            now = time.time()
            if now - entry['created_at'] > 300:
                del pairs[code]
                self.send_json(None, 200)
                return
            self.send_json({
                'code': code,
                'token': entry['token'],
                'ha_url': entry['ha_url'],
                'created_at': entry['created_at'],
            })

        elif path == '/api/pair-page':
            # 获取配对页面 URL（供前端在 QR 码中使用）
            self.send_json({'url': f'http://{get_local_ip()}:8764/pair.html'})

        else:
            self.send_json({'error': 'Not found'}, 404)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == '/api/firebase/pairs.json':
            # Firebase 风格：POST 创建配对
            content_len = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_len).decode('utf-8') if content_len else '{}'
            try:
                data = json.loads(body)
            except:
                data = {}
            code = generate_code()
            pairs[code] = {
                'code': code,
                'token': None,
                'ha_url': None,
                'created_at': time.time(),
            }
            # Firebase 返回格式：{"name": "code"}
            self.send_json({'name': code})

        elif path.startswith('/pair/'):
            # 手机提交配对
            code = path.split('/')[2]
            if code not in pairs:
                self.send_html('<h2 style="color:#ef4444;text-align:center;padding:40px">❌ 配对码无效</h2>')
                return

            content_len = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_len).decode('utf-8')
            params = urllib.parse.parse_qs(body)

            token = params.get('ha_token', [''])[0].strip()
            ha_url = params.get('ha_url', [''])[0].strip()

            if not token:
                msg = '⚠️ 请填写令牌'
                self.send_html(render_pair_page(code, f'http://{get_local_ip()}:{PORT}/pair/{code}', msg))
                return

            pairs[code]['token'] = token
            pairs[code]['ha_url'] = ha_url

            # 成功后显示成功页面
            self.send_json({'ok': True, 'message': '配对成功，门禁屏将自动获取配置'})

        else:
            self.send_json({'error': 'Not found'}, 404)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_PATCH(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if re.match(r'^/api/firebase/pairs/[^/]+\.json$', path):
            # Firebase PATCH: 更新配对（提交令牌）
            code = path.split('/')[4].replace('.json', '')
            content_len = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_len).decode('utf-8') if content_len else '{}'

            if code not in pairs:
                self.send_json({'error': '配对码不存在'}, 404)
                return

            try:
                data = json.loads(body)
            except:
                data = {}

            if 'token' in data and data['token']:
                pairs[code]['token'] = data['token']
            if 'ha_url' in data:
                pairs[code]['ha_url'] = data.get('ha_url', '')

            self.send_json({
                'code': code,
                'token': pairs[code]['token'],
                'ha_url': pairs[code]['ha_url'],
                'created_at': pairs[code]['created_at'],
            })
        else:
            self.send_json({'error': 'Not found'}, 404)

    def send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
        self.wfile.write(body)

    def send_html(self, html, status=200):
        body = html.encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    local_ip = get_local_ip()
    print(f'🌤️  Weather Clock 配对服务器')
    print(f'📡  启动于 http://{local_ip}:{PORT}')
    print(f'🔗  API: http://{local_ip}:{PORT}/api/health')
    print(f'⏰  配对码有效期: 5分钟')
    print()

    server = http.server.HTTPServer(('0.0.0.0', PORT), PairHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\n服务器已停止')
        server.shutdown()
