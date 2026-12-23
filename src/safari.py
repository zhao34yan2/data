"""Public rules, matched locally. Never submit account data to the issuer."""
import html
import os
import re
import subprocess
from datetime import date
from pathlib import Path
from urllib.request import urlopen

SOURCE = 'https://ccc.spdb.com.cn/miniSite/2345/dhnvkah/tk.shtml'
SNAPSHOT = dict(lounge=3, ride=3, cap=3, insured=1500, monthly=500, campaign=6000,
                date='2026-12-22', status='offline')


def number(pattern, text):
    match = re.search(pattern, text)
    if not match:
        raise ValueError('Unrecognised terms')
    return int(match[1])


def parse(body):
    text = re.sub(r'\s+', '', html.unescape(re.sub('<[^>]+>', '', body.decode('utf-8')))).lower()
    a = text.index('全球机场及高铁贵宾厅活动细则')
    b = text.index('机场及高铁站免费接送机/站权益', a)
    c = text.index('航班延误险活动1、活动有效期', b)
    d = text.index('safari卡境外消费1%返现活动细则', c)
    lounge, ride, cover, cash = text[a:b], text[b:c], text[c:d], text[d:]
    for section, required in [
        (lounge, ['浦发银行美国运通safari信用卡','每自然月最高可获得1点','点数发放后一年内','1点/人次']),
        (ride, ['自缴纳年费次月起','次月月底前获得1点龙腾','自发放起的一年内','舒适车型每次使用占用1点','商务车型每次使用占用2点']),
        (cover, ['年费豁免资格','达标次月15日','连续6个自然月','每3个连续自然月最多可享受1次保障']),
        (cash, ['2026年2月1日00:00:00至2027年1月31日','37开头','成功报名','祥运版','境外线下消费'])]:
        if any(fragment not in section for fragment in required):
            raise ValueError('Changed terms')
    if any('2026年1月1日至2026年12月31日' not in section for section in (lounge,ride,cover)):
        raise ValueError('Changed activity period')
    return dict(lounge=number(r'每自然月合格消费([1-9]\d?)笔', lounge),
                ride=number(r'自缴纳年费次月起每个自然月合格消费([1-9]\d?)笔', ride),
                cap=number(r'每位持卡人最多可获([1-9]\d?)次活动奖励', ride),
                insured=number(r'最高赔付金额不超过(\d{1,7})元', cover),
                monthly=number(r'每卡每个自然月累计最高可获得(\d{1,7})元', cash),
                campaign=number(r'每卡累计最高可获得(\d{1,7})元', cash),
                date=date.today().isoformat(),status='online')


def lookup():
    try:
        if os.name=='nt':
            curl = Path(os.environ['SystemRoot'])/'System32'/'curl.exe'
            # Windows TLS, fixed URL, no user configuration or redirects.
            body = subprocess.run([str(curl),'-q','-fsS','--max-time','8','--max-filesize','1048576',SOURCE],
                                  capture_output=True,check=True,timeout=10,
                                  creationflags=subprocess.CREATE_NO_WINDOW).stdout
        else:
            with urlopen(SOURCE,timeout=8) as res:
                body = res.read(1048576)
        return parse(body)
    except (ValueError, UnicodeError):
        return dict(SNAPSHOT,status='changed')
    except (OSError,KeyError,subprocess.SubprocessError):
        return SNAPSHOT.copy()

