#!/usr/bin/env python3
"""سرور آزمایشی: فایل‌های emval-pwa را سرو می‌کند و قرارداد GAS را شبیه‌سازی می‌کند."""
import json, os, sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

ASSETS = [
    {"rowIndex":2,"rowId":"1","code":"1001","name":"لپ‌تاپ","custodian":"رضا احمدی","personnel":"6004","costCenter":"IT-01","location":"اتاق ۲","section":"فنی","status":"تأیید شده","auditNote":"","lastCheck":""},
    {"rowIndex":3,"rowId":"2","code":"1002","name":"مانیتور","custodian":"رضا احمدی","personnel":"6004","costCenter":"IT-01","location":"اتاق ۲","section":"فنی","status":"","auditNote":"","lastCheck":""},
    {"rowIndex":4,"rowId":"3","code":"1003","name":"صندلی","custodian":"مریم کریمی","personnel":"7001","costCenter":"ADM-02","location":"اتاق ۵","section":"اداری","status":"نیازمند تعمیر","auditNote":"","lastCheck":""},
    {"rowIndex":5,"rowId":"4","code":"1004","name":"کیبورد","custodian":"مریم کریمی","personnel":"7001","costCenter":"ADM-02","location":"اتاق ۵","section":"اداری","status":"","auditNote":"","lastCheck":""},
]


def custodians():
    m = {}
    for a in ASSETS:
        c = m.setdefault(a["personnel"], {"code": a["personnel"], "name": a["custodian"],
                                          "location": a["location"], "total": 0, "checked": 0})
        c["total"] += 1
        if a["status"] == "تأیید شده":
            c["checked"] += 1
    return list(m.values())


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,PUT,OPTIONS")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def _json(self, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path != "/api":
            return super().do_GET()
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        act = q.get("action", "")
        if act == "health":
            return self._json({"ok": True, "data": {"time": "2026-12-06T12:00:00Z", "rows": len(ASSETS)}})
        if act == "listCustodians":
            return self._json({"ok": True, "data": custodians()})
        if act == "getByPersonnel":
            items = [a for a in ASSETS if a["personnel"] == q.get("code", "")]
            if not items:
                return self._json({"ok": False, "error": "برای کد پرسنلی %s اموالی ثبت نشده است" % q.get("code", "")})
            return self._json({"ok": True, "data": {"items": items}})
        if act == "searchAsset":
            items = [a for a in ASSETS if a["code"] == q.get("code", "")]
            return self._json({"ok": True, "data": {"items": items}})
        return self._json({"ok": False, "error": "اکشن ناشناخته"})

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n).decode("utf-8", "replace")
        try:
            req = json.loads(raw)
        except Exception:
            return self._json({"ok": False, "error": "بدنهٔ درخواست JSON معتبر نیست"})
        act = req.get("action")
        if act == "updateAudit":
            n_ok = 0
            for ch in req.get("changes", []):
                for a in ASSETS:
                    if a["rowIndex"] == ch.get("rowIndex"):
                        a["status"] = ch.get("status") or "تأیید شده"
                        a["auditNote"] = ch.get("note") or ""
                        a["lastCheck"] = "1404/09/15 12:00"
                        n_ok += 1
            return self._json({"ok": True, "data": {"updated": n_ok}})
        if act == "transferCustodian":
            for a in ASSETS:
                if a["rowIndex"] == req.get("rowIndex"):
                    a["custodian"] = req.get("custodianName", "")
                    a["personnel"] = req.get("custodianCode", "")
                    a["status"] = "تأیید شده"
                    return self._json({"ok": True, "data": {"rowIndex": a["rowIndex"]}})
            return self._json({"ok": False, "error": "ردیف پیدا نشد"})
        return self._json({"ok": False, "error": "اکشن ناشناخته"})


    def do_PUT(self):
        """dev helper: اجازه می‌دهد محتوای فایل با مالکیت shell نوشته شود"""
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n)
        try:
            req = json.loads(raw.decode("utf-8"))
        except Exception:
            return self._json({"ok": False, "error": "bad json"})
        rel = (req.get("path") or "").lstrip("/")
        if not rel or ".." in rel:
            return self._json({"ok": False, "error": "bad path"})
        full = os.path.join(ROOT, rel)
        try:
            if os.path.exists(full):
                os.remove(full)
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, "w", encoding="utf-8") as f:
                f.write(req.get("content") or "")
            os.chmod(full, 0o664)
            return self._json({"ok": True, "path": rel, "bytes": len(req.get("content") or "")})
        except Exception as e:
            return self._json({"ok": False, "error": str(e)})


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print("serving %s on http://127.0.0.1:%d" % (ROOT, port))
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
