"""卡记 · 本机个人信用卡账本"""
import ctypes
import json
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
import webbrowser
import unicodedata
import safari
from backup import Backups, Problem
from benefits import CATALOG
from contextlib import closing
from datetime import date, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen

BASE = Path(sys.executable if getattr(sys, 'frozen', False) else __file__).resolve().parent
ASSETS = Path(getattr(sys, '_MEIPASS', BASE))
DATABASE = BASE / 'cards.sqlite3'
PORT = int(os.environ.get('KAJI_PORT', '8766'))
URL = f'http://127.0.0.1:{PORT}'
TOKEN = secrets.token_urlsafe(32)
TABLES = ('cards', 'expenses', 'bills', 'payments', 'perks', 'uses')
LIMIT = 24 * 1024 * 1024


BANK_GROUPS = [
   ['浦发银行','浦发','上海浦东发展银行','上海浦东发展','SPDB'],
   ['建设银行','建设','中国建设银行','建行','CCB'],
   ['邮储银行','邮储','中国邮政储蓄银行','邮政储蓄银行','邮政储蓄','PSBC'],
   ['华夏银行','华夏','HXB'],['北京银行','北京','北银'],
   ['招商银行','招商','招行','CMB'],['工商银行','工商','中国工商银行','工行','ICBC'],
   ['农业银行','农业','中国农业银行','农行','ABC'],['中国银行','中行','BOC'],
   ['交通银行','交通','交行'],['平安银行','平安'],['兴业银行','兴业'],
   ['中信银行','中信'],['广发银行','广发'],['民生银行','民生','中国民生银行'],
   ['光大银行','光大','中国光大银行']
 ]
BANK_NAMES = {name: group[0] for group in BANK_GROUPS for name in group}


def bank_name(name):
    key = ''.join(unicodedata.normalize('NFKC',name).split()).upper()
    return BANK_NAMES.get(key,key)


def require(condition, message='内容不完整，请检查输入或备份文件'):
    if not condition:
        raise ValueError(message)


def validate(data):
    require(isinstance(data, dict) and set(data) == set(TABLES))
    index = {}
    for key in TABLES:
        require(isinstance(data[key], list))
        index[key] = {}
        for item in data[key]:
            require(isinstance(item, dict))
            ident = item['id']
            require(isinstance(ident, str) and re.fullmatch('[a-f0-9-]{36}', ident))
            require(ident not in index[key], '记录编号重复')
            index[key][ident] = item
            fields = dict(cards='bank name tail limit statement due fee feeDate theme',
                          expenses='card day amount category note period',
                          bills='card period amount due',
                          payments='bill day amount',
                          perks='card name category total start end cycle note',
                          uses='perk day')[key]
            expected = set(fields.split()) | {'id'}
            if key == 'perks' and 'ruleId' in item:
                expected.add('ruleId')
                require(isinstance(item['ruleId'], str) and re.fullmatch(r'safari26:[012]|(?:hx|psbc):[0-9]{1,2}',item['ruleId']))
            if key == 'perks' and 'openingUsed' in item:
                expected.add('openingUsed')
            if key == 'expenses' and 'settlement' in item:
                expected.add('settlement')
                s = item['settlement']
                require(isinstance(s, dict) and set(s)=={'merchant','date','micros'})
                require(isinstance(s['merchant'], str) and len(s['merchant'])<=80)
                require(isinstance(s['date'], str))
                if s['date']:
                    require(date.fromisoformat(s['date']).isoformat()==s['date']
                            and item['day']<=s['date']<='2199-12-31', '到账日期不能早于刷卡日期')
                if s['micros'] is not None:
                    require(type(s['micros']) is int and 0<=s['micros']<=999999999999999, '到账金额无效')
                    require(s['date'] and s['date']<=date.today().isoformat(), '请填写实际到账日期，未来日期只能登记预计到账日')
            require(set(item) == expected)
            for k in fields.split():
                v = item[k]
                if key=='cards' and k in ('statement','due','fee','limit') and v is None:
                    continue
                if key=='perks' and k=='start' and v=='' and item.get('openingUsed',0) is None:
                    continue
                if k in ('amount','limit','fee','total') or (key=='cards' and k in ('statement','due','theme')):
                    low, high = {'statement':(1,31),'due':(1,31),'theme':(0,3),
                                 'total':(1,9999),'amount':(1,99999999999)}.get(k,(0,99999999999))
                    require(type(v) is int and low <= v <= high, '金额、日期或次数超出范围')
                else:
                    require(isinstance(v, str) and len(v) <= (200 if k=='note' else 50))
                    if k not in ('feeDate','end','note','tail'):
                        require(v.strip(), '请填写必填项')
                    if k in ('day','start','end','due','period','feeDate') and v:
                        ds = v + '-01' if k == 'period' else v
                        require(date.fromisoformat(ds).isoformat()==ds and '1900'<=ds[:4]<='2199','日期无效')
                    if k in ('card','bill','perk'):
                        require(v in index[k+'s'], '请先处理关联记录')
            if key == 'cards':
                require(not item['tail'] or re.fullmatch('[0-9]{4}', item['tail']), '只需填写卡号后四位')
            if key in ('expenses','payments','uses'):
                require(item['day'] <= date.today().isoformat(), '记录日期不能晚于今天')
            if key == 'perks':
                require(item['cycle'] in ('once','month','year'))
                opening = item.get('openingUsed',0)
                require(opening is None or type(opening) is int and 0<=opening<=item['total'], '期初已用次数超出范围')
                require(not item['end'] or item['end']>=item['start'], '到期日早于生效日')
    tails = [(bank_name(v['bank']),v['tail']) for v in data['cards'] if v['tail']]
    require(len(set(tails))==len(tails), '该银行已有相同尾号的卡')
    require(len({(v['card'], v['period']) for v in data['bills']})==len(data['bills']), '该卡本期已有账单，请编辑原账单')
    paid = {}
    for p in data['payments']:
        b = p['bill']
        paid[b] = paid.get(b,0) + p['amount']
        require(paid[b]<=index['bills'][b]['amount'], '累计还款不能超过账单金额')
    counts = {}
    for u in data['uses']:
        p = index['perks'][u['perk']]
        d = u['day']
        require(d>=p['start'] and (not p['end'] or d<=p['end']), '使用记录超出权益有效期')
        size = {'once':0,'month':7,'year':4}[p['cycle']]
        key = (p['id'], d[:size])
        opening = p.get('openingUsed',0)
        require(opening is not None, '请先核对权益余次')
        counts[key] = counts.get(key,opening if d[:size]==p['start'][:size] else 0)+1
        require(counts[key]<=p['total'], '该周期可用次数不足')


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',',':')).encode('utf-8')


def ledger(change=None):
    with closing(sqlite3.connect(DATABASE,timeout=10)) as db, db:
        db.execute('BEGIN IMMEDIATE' if change else 'BEGIN')
        db.execute('CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY, rev INTEGER, body BLOB)')
        row = db.execute('SELECT rev,body FROM ledger WHERE id=1').fetchone()
        rev, body = row or (0, encode({k:[] for k in TABLES}))
        if change:
            require(change['rev']==rev, '账本已在其他窗口更新，请刷新页面再试')
            validate(change['data'])
            if row and not change.get('restore'):
                old = json.loads(body)
                paid_ids = {p['bill'] for p in old['payments']}
                locked = {b['id']:(b['card'],b['period']) for b in old['bills'] if b['id'] in paid_ids}
                for bill in change['data']['bills']:
                    if bill['id'] in locked:
                        require(locked[bill['id']]==(bill['card'],bill['period']), '已有还款，请先撤销还款再更换卡片或账期')
            new = encode(change['data'])
            require(len(new)<LIMIT-1024, '文件太大')
            if row and new!=body:
                folder = BASE / 'backups'
                folder.mkdir(exist_ok=True)
                prefix = datetime.now().strftime('before-restore-%Y%m%d-%H%M%S-%f') if change.get('restore') else date.today().isoformat()
                target = folder / (prefix + '.json')
                if not target.exists():
                    temp = target.with_suffix('.tmp')
                    temp.write_bytes(encode({'format':'kaji-v1','data':json.loads(body)}))
                    temp.replace(target)
                    for old in sorted(folder.glob('????-??-??.json'))[:-30]:
                        old.unlink(missing_ok=True)
            rev += 1
            body = new
            db.execute('INSERT OR REPLACE INTO ledger VALUES (1,?,?)',(rev,body))
        db.execute("CREATE TABLE IF NOT EXISTS prefs (key TEXT PRIMARY KEY, value TEXT)")
        enabled = db.execute("SELECT 1 FROM prefs WHERE key='reminder' AND value='on'").fetchone()
        return {'rev':rev, 'data':json.loads(body), 'reminder':bool(enabled)}


def backup_data():
    data = ledger()['data']
    validate(data)
    return data


backups = Backups(DATABASE, backup_data)


def remind():
    while True:
        try:
            with closing(sqlite3.connect(DATABASE)) as db, db:
                prefs = dict(db.execute("SELECT key,value FROM prefs"))
                now = date.today()
                if prefs.get('reminder')=='on' and prefs.get('last') != now.isoformat():
                    data = ledger()['data']
                    due = [b for b in data['bills'] if (date.fromisoformat(b['due'])-now).days<=3
                           and sum(p['amount'] for p in data['payments'] if p['bill']==b['id'])<b['amount']]
                    if due:
                        db.execute("INSERT OR REPLACE INTO prefs VALUES ('last',?)",(now.isoformat(),))
                        db.commit()
                        ctypes.windll.user32.MessageBoxW(0, f'有 {len(due)} 笔账单已逾期或将在 3 天内到期，请打开卡记核对。','卡记 · 还款提醒', 64)
        except (sqlite3.Error, OSError):
            pass
        time.sleep(60)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, payload, mime='application/json', status=200):
        if not isinstance(payload,bytes):
            payload = encode(payload)
        self.send_response(status)
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Length',str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.headers.get('Host') != URL[7:]:
            return self.send({},status=403)
        files = {'/':('index.html','text/html'),'/app.js':('app.js','text/javascript'),
                 '/style.css':('style.css','text/css'),'/design-tokens.css':('design-tokens.css','text/css'),
                 '/icon.png':('icon.png','image/png'),'/wallet.webp':('wallet.webp','image/webp')}
        if self.path in files:
            name,mime = files[self.path]
            body = (ASSETS/name).read_bytes()
            if name=='index.html':
                body = body.replace(b'__TOKEN__', TOKEN.encode())
            return self.send(body,mime)
        if self.path=='/ping':
            return self.send({'name':'kaji-local-v1'})
        if self.path=='/backup' and self.headers.get('X-Kaji')==TOKEN:
            return self.send(backups.status())
        if self.path=='/rules/safari' and self.headers.get('X-Kaji')==TOKEN:
            return self.send(dict(safari.lookup(),source=safari.SOURCE))
        if self.path=='/data' and self.headers.get('X-Kaji')==TOKEN:
            try:
                return self.send(dict(ledger(),catalog=CATALOG,banks=BANK_NAMES))
            except (sqlite3.Error,ValueError,OSError):
                return self.send({'error':'无法读取本地账本，请检查数据库和目录权限'},status=500)
        self.send({},status=404)

    def do_POST(self):
        if (self.headers.get('Host')!=URL[7:] or self.headers.get('Origin')!=URL
                or self.headers.get('X-Kaji')!=TOKEN):
            return self.send({'error':'请刷新页面后重试'},status=403)
        if self.path=='/quit':
            self.send({'ok':True})
            threading.Thread(target=self.server.shutdown,daemon=True).start()
            return
        if self.path not in ('/data','/reminder','/backup'):
            return self.send({},status=404)
        try:
            n = int(self.headers.get('Content-Length','0'))
            require(0<n<=LIMIT, '备份为空或超过 24 MB')
            change = json.loads(self.rfile.read(n))
            require(isinstance(change,dict) and change)
            if self.path=='/backup':
                command = change.get('cmd')
                require(os.name=='nt' or command=='now','微云授权仅支持 Windows')
                return self.send(backups.action(command))
            if self.path=='/reminder':
                require(os.name=='nt' and isinstance(change['enabled'],bool),'弹窗提醒仅支持 Windows')
                with closing(sqlite3.connect(DATABASE)) as db, db:
                    db.execute("INSERT OR REPLACE INTO prefs VALUES ('reminder',?)", ('on' if change['enabled'] else 'off',))
                return self.send({'reminder':change['enabled']})
            result = ledger(change)
            backups.changed()
        except Problem as exc:
            return self.send({'error':str(exc)}, status=400)
        except (TypeError,KeyError,ValueError,RecursionError,OverflowError) as err:
            return self.send({'error':str(err) if type(err)==ValueError and str(err)[:1].isascii()==False else '无效的记录或备份文件'},status=400)
        except (OSError,sqlite3.Error):
            return self.send({'error':'保存失败，请检查磁盘空间和写入权限'},status=500)
        self.send(result)


class LocalServer(ThreadingHTTPServer):
    # Windows SO_REUSEADDR can route separate requests to different running copies.
    allow_reuse_address = os.name != 'nt'


def main():
    show = '--background' not in sys.argv[1:] and not os.environ.get('KAJI_NO_BROWSER')
    try:
        server = LocalServer(('127.0.0.1',PORT),Handler)
    except OSError:
        with urlopen(URL+'/ping',timeout=2) as reply:
            require(json.load(reply).get('name')=='kaji-local-v1','端口已占用')
        if show:
            webbrowser.open(URL)
        return
    with server:
        ledger()
        backups.start()
        if os.name=='nt':
            threading.Thread(target=remind, daemon=True).start()
        if show:
            threading.Timer(.4,lambda:webbrowser.open(URL)).start()
        server.serve_forever()


if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        if '--background' in sys.argv[1:]:
            sys.exit(1)  # Report failure to Task Scheduler without opening a dialog at logon.
        if os.name=='nt' and not os.environ.get('KAJI_NO_BROWSER'):
            ctypes.windll.user32.MessageBoxW(0, f'请检查程序所在目录是否可写，或端口 {PORT} 是否被占用。\n{exc}', '卡记未能启动', 16)
        else:
            raise

