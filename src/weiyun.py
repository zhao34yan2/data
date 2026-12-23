"""Tencent Weiyun MCP client. Secrets never go into the ledger or logs."""
import base64
import hashlib
import json
import os
import platform
import secrets
import struct
import urllib.request
from urllib.parse import urlsplit
import ctypes

BASE = "https://www.weiyun.com"
VERSION = "2026.12.23"
BACKUP_FOLDER = "card"


class Problem(Exception):
    """Only fixed, non-sensitive messages may be shown to the user."""


def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".pending-" + secrets.token_hex(5))
    try:
        with temp.open("xb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


class Blob(ctypes.Structure):
    _fields_ = [('size', ctypes.c_uint32), ('data', ctypes.c_void_p)]


def dpapi(data, encrypt):
    # Windows user-scoped protection, with no interactive prompts.
    raw = ctypes.create_string_buffer(data)
    source = Blob(len(data), ctypes.addressof(raw))
    output = Blob()
    crypt = ctypes.windll.crypt32
    fn = crypt.CryptProtectData if encrypt else crypt.CryptUnprotectData
    if not fn(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(output)):
        raise Problem("无法读取或保存微云授权，请在当前 Windows 用户下重新授权。")
    try:
        return ctypes.string_at(output.data, output.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(output.data))


def protect(path, data):
    atomic(path, dpapi(data, True))


def unprotect(path):
    try:
        return dpapi(path.read_bytes(), False)
    except Exception:
        raise Problem("无法读取微云授权，请重新授权。") from None


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request_json(path, data, token=None):
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
    if token:
        headers["WyHeader"] = "mcp_token=" + token
    req = urllib.request.Request(BASE + path, json.dumps(data).encode(), headers)
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=25) as resp:
            raw = resp.read(4_000_000).decode()
            if raw.startswith(("event:", "data:")):
                raw = next(v[5:] for v in raw.splitlines() if v.startswith("data:"))
            return json.loads(raw)
    except Exception:
        raise Problem("微云连接失败，请检查网络或重新授权。") from None


def begin(folder):
    code = secrets.token_hex(8)
    protect(folder / "auth.pending", code.encode())
    return BASE + "/authorize/token?code=" + code


def finish(folder):
    pending = folder / "auth.pending"
    if not pending.exists():
        raise Problem("请先打开微云授权页。")
    response = request_json("/api/v3/mcp/token/code", {"code": unprotect(pending).decode()})
    if not response.get("token"):
        raise Problem("尚未收到微云授权，请完成授权后重试。如链接过期请重新打开授权页。")
    protect(folder / "candidate.bin", response["token"].encode())
    pending.unlink(missing_ok=True)


def _rol(v, n):
    return ((v << n) | (v >> (32-n))) & 0xffffffff


def sha_blocks(data, stop):
    # FTN needs the SHA-1 chaining words before final padding, in little endian.
    state = (0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0)
    blocks = []
    for pos in range(0, stop, 64):
        words = list(struct.unpack_from(">16I", data, pos))
        for i in range(16, 80):
            words.append(_rol(words[i-3] ^ words[i-8] ^ words[i-14] ^ words[i-16], 1))
        a,b,c,d,e = state
        for i, w in enumerate(words):
            if i < 20:
                v = ((b & c) | (~b & d)) + 0x5a827999
            elif i < 40:
                v = (b ^ c ^ d) + 0x6ed9eba1
            elif i < 60:
                v = ((b & c) | (d & (b | c))) + 0x8f1bbcdc
            else:
                v = (b ^ c ^ d) + 0xca62c1d6
            a,b,c,d,e = (_rol(a,5) + v + e + w) & 0xffffffff, a, _rol(b,30), c, d
        state = tuple((x+y) & 0xffffffff for x,y in zip(state, (a,b,c,d,e)))
        if (pos+64) % 524288 == 0:
            blocks.append(struct.pack("<5I", *state).hex())
    return blocks, struct.pack("<5I", *state).hex()


def upload_info(name, data):
    stop = (len(data)-1)//128*128
    blocks, check = sha_blocks(data, stop)
    digest = hashlib.sha1(data).hexdigest()
    return dict(filename=name, file_size=len(data), file_sha=digest,
                file_md5=hashlib.md5(data).hexdigest(), block_sha_list=blocks+[digest],
                check_sha=check, check_data=base64.b64encode(data[stop:]).decode())


class Cloud:
    def __init__(self, token_path):
        self.token = unprotect(token_path).decode()

    def call(self, method, **args):
        args["req_header"] = {"qua": "WINDOWS_"+platform.version()+"_KAJI_"+VERSION, "version":"1.0.3"}
        packet = {"jsonrpc":"2.0", "id":secrets.randbelow(1000000)+1, "method":"tools/call",
                  "params":{"name":"weiyun."+method, "arguments":args}}
        reply = request_json("/api/v3/mcpserver", packet, self.token)
        result = reply.get("result", {})
        try:
            data = result.get("structuredContent") or json.loads(next(
                item["text"] for item in result["content"] if item.get("type")=="text"))
            if isinstance(data, dict) and not (result.get("isError") or data.get("error") or data.get("code")):
                return data
        except (KeyError, ValueError, TypeError, StopIteration):
            pass
        raise Problem("微云未接受请求，请检查授权范围、有效期和剩余空间。")

    def backup_directory(self):
        offset = 0
        while True:
            page = self.call("list", get_type=1, limit=50, offset=offset)
            directories = page.get("dir_list") or []
            for entry in directories:
                if entry.get("dir_name") == BACKUP_FOLDER and entry.get("dir_key"):
                    return entry["dir_key"]
            offset += len(directories)
            if not directories or page.get("finish_flag") or offset >= int(page.get("total_dir_count",offset)):
                raise Problem("微云授权目录下未找到“card”文件夹，已暂停上传。")

    def upload(self, name, blob, directory):
        info = upload_info(name, blob)
        info["pdir_key"] = directory
        for _ in range(10 + len(blob)//16384):
            ticket = self.call("upload", **info)
            if ticket.get("file_exist") or int(ticket.get("upload_state",0)) == 2:
                return ticket
            channels = ticket.get("channel_list", [])
            part = next((c for c in channels if int(c.get("len",0)) > 0), None)
            if not part or not ticket.get("upload_key"):
                raise Problem("微云没有返回可用的上传通道。")
            start = int(part.get("offset",0))
            if not 0 <= start < len(blob):
                raise Problem("微云上传位置异常。")
            chunk = blob[start:start+int(part["len"])]
            resp = self.call("upload", pdir_key=directory, filename=name, file_size=len(blob), file_sha=info["file_sha"],
                             check_sha=info["check_sha"], block_sha_list=[], upload_key=ticket["upload_key"],
                             channel_list=channels, channel_id=int(part.get("id",0)), ex=ticket.get("ex",""),
                             file_data=base64.b64encode(chunk).decode())
            if int(resp.get("upload_state",0)) == 2:
                return resp
        raise Problem("微云上传未完成。")

    def find_backup(self, directory, name, size):
        listing = self.call("list", dir_key=directory, limit=50, order_by=2, asc=False, get_type=2)
        return next((x["file_id"] for x in listing.get("file_list") or []
                     if x["filename"] == name and int(x["file_size"]) == size
                     and (x.get("pdir_key") or listing.get("pdir_key")) == directory), None)

    def roundtrip(self, name, blob, expected_dir):
        directory = self.backup_directory()
        if directory != expected_dir:
            raise Problem("微云 card 目录已变化，请重新授权。")
        file_id = self.find_backup(directory, name, len(blob))
        if not file_id:
            self.upload(name, blob, directory)
            file_id = self.find_backup(directory, name, len(blob))
        if not file_id:
            raise Problem("微云“card”内未找到刚上传的文件，暂未确认备份。")
        items = self.call("download",items=[{"file_id":file_id,"pdir_key":directory}]).get("items",[])
        item = next((f for f in items if f.get("file_id")==file_id), None)
        if not item:
            raise Problem("无法下载验证，请检查微云目录的读取权限。")
        url = item["https_download_url"]
        parsed = urlsplit(url)
        if parsed.scheme != "https" or not (parsed.hostname or "").endswith((".qq.com",".weiyun.com",".qpic.cn",".myqcloud.com",".gtimg.com")):
            raise Problem("微云下载地址不在允许范围内，未完成回读验证。")
        headers = {"Cookie":item["cookie"]} if item.get("cookie") else {}
        with urllib.request.build_opener(NoRedirect()).open(urllib.request.Request(url,headers=headers),timeout=30) as stream:
            restored = stream.read(len(blob)+1)
        if restored != blob:
            raise Problem("微云回读内容不一致，已保留本地备份。")
        return file_id
