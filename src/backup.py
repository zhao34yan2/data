"""Snapshot the current ledger in the same format as the Restore button."""
import hashlib
import json
import re
from pathlib import Path
import threading
import time
from datetime import datetime
from weiyun import BACKUP_FOLDER, Problem, Cloud, atomic, begin, finish

NAME = re.compile(r"card-[0-9]{8}-[0-9]{6}-[0-9]{6}\.json")


def snapshots(folder):
    return sorted((p for p in folder.glob('card-*.json')
                  if NAME.fullmatch(p.name) and not p.is_symlink() and p.is_file()), reverse=True)


def stamp():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


class Backups:
    def __init__(self, path, snapshot):
        self.snapshot = snapshot
        self.path = path
        self.private = path.parent / "work" / "backup-private"
        self.local = path.parent / "backups" / "latest"
        self.own_token = self.private/"cloud.bin"
        self.statefile = self.private/"status.json"
        self.lock = threading.Lock()
        self.schedule = threading.Lock()
        self.wake = threading.Event()
        self.busy = False
        self.error = ""
        self.state = {}
        self.due = None
        self.force = False
        self.retry = 0
        if self.statefile.exists():
            try:
                self.state = dict(json.loads(self.statefile.read_text(encoding="utf8")))
            except Exception:
                self.error = "状态文件不可读，已保留历史文件。"

    @property
    def token(self):
        # A local installation may reference an existing Windows-protected grant.
        # No grant or installation-specific path is embedded in the portable package.
        return Path(self.state['linked']) if self.state.get('linked') else self.own_token

    def save(self, **changes):
        updated = {**self.state, **changes}
        atomic(self.statefile, json.dumps(updated).encode())
        self.state = updated

    def status(self):
        state = self.state
        return dict(connected=bool(state.get("directory")), pending=any((self.private/n).exists() for n in ("auth.pending","candidate.bin")),
                    local=state.get("last_local"), cloud=state.get("last_cloud") if state.get("destination")==BACKUP_FOLDER else None, count=state.get("count"),
                    verified=state.get("verified"), busy=self.busy, error=self.error,
                    queued=self.due is not None,
                    latest=state.get("latest"), uploaded=state.get("uploaded"))

    def changed(self, delay=300, force=False):
        with self.schedule:
            due = time.time()+delay
            self.due = min(self.due or due, due)
            self.force = force or self.force
            self.wake.set()

    def start(self):
        self.changed(0)
        threading.Thread(target=self.loop, name="DatabaseBackup", daemon=True).start()

    def loop(self):
        while True:
            self.wake.clear()
            if self.due is None:
                self.wake.wait()
                continue
            if self.wake.wait(max(0, self.due-time.time())):
                continue
            with self.lock:
                with self.schedule:
                    self.due = None
                    force, self.force = self.force, False
                self.busy = True
                try:
                    self.run(force)
                    self.error = ""
                    self.retry = 0
                except Exception as exc:
                    self.error = (str(exc) if isinstance(exc,Problem) else "备份过程出错，请检查磁盘、网络及授权。")+" 稍后自动重试。"
                    self.retry = min(3600, max(300,self.retry*2))
                    self.changed(self.retry)
                finally:
                    self.busy = False

    def run(self, force=False):
        data = self.snapshot()
        if not any(data.values()) and not force and not self.state.get('latest'):
            return
        raw = json.dumps({'format':'kaji-v1', 'data':data},ensure_ascii=False,separators=(',',':')).encode()
        count = len(data['cards'])
        digest = hashlib.sha256(raw).hexdigest()
        latest = self.local/self.state.get("latest","")
        if (force or self.state.get("digest")!=digest or not NAME.fullmatch(latest.name) or latest.parent != self.local or latest.is_symlink() or not latest.is_file()
                or latest.read_bytes()!=raw):
            latest = self.local/datetime.now().strftime("card-%Y%m%d-%H%M%S-%f.json")
            atomic(latest,raw)
            if latest.read_bytes()!=raw:
                raise Problem("本地账本备份校验失败。")
            self.save(latest=latest.name,digest=digest,last_local=stamp(),count=count)
            self.prune()
        if self.state.get("directory") and (self.state.get("uploaded")!=latest.name or
                                    self.state.get("destination")!=BACKUP_FOLDER):
            Cloud(self.token).roundtrip(latest.name,raw,self.state["directory"])
            self.save(uploaded=latest.name,last_cloud=stamp(),destination=BACKUP_FOLDER)

    def prune(self):
        seen = set()
        for path in snapshots(self.local):
            day = path.name[5:13]
            if day in seen or len(seen)>=30:
                if path.name != self.state.get("latest"):
                    path.unlink(missing_ok=True)
            else:
                seen.add(day)

    def action(self, cmd):
        if cmd=="now":
            self.changed(0, force=True)
            return {"message":"已安排立即备份。"}
        if not self.lock.acquire(blocking=False):
            raise Problem("正在备份，请稍后再试。")
        try:
            if cmd=="authorize":
                return {"url":begin(self.private)}
            if cmd=="connect":
                candidate = self.private/"candidate.bin"
                if (self.private/"auth.pending").exists() or not candidate.exists():
                    finish(self.private)
                directory = Cloud(candidate).backup_directory()
                candidate.replace(self.own_token)
                self.save(directory=directory,linked=None,verified=stamp(),uploaded=None,last_cloud=None)
                self.changed(0)
                return {"message":"已连接微云的“card”文件夹，正在备份账本。"}
            if cmd=="disconnect":
                for path in [self.own_token,self.private/"candidate.bin",self.private/"auth.pending"]:
                    path.unlink(missing_ok=True)
                self.save(directory=None,linked=None,uploaded=None,last_cloud=None,verified=None)
                self.error=""
                return {"message":"本机已断开微云，保留本地自动备份。"}
            raise Problem("操作不存在。")
        finally:
            self.lock.release()
