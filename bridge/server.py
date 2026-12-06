"""
OpenGarden bridge — Phase 1b/3: CA packaging + capture / passthrough / local / revert.

Modes (OG_MODE):
  passthrough    Serve generated local CA (with intretech_crc32 header), terminate
                 port 8443 TLS locally, relay plaintext to upstream cloud, and log
                 bidirectional frames. (Default)
  local          Serve generated local CA, terminate port 8443 TLS locally, handle
                 the garden WebSocket protocol fully offline (zero cloud on 8443),
                 and expose local REST control on OG_API_PORT (default 8099).
  capture-local  Serve generated local CA, terminate port 8443 TLS locally, and
                 log inbound plaintext bytes without upstream relay.
  stock-probe    Serve original vendor CA verbatim at versionCode 300000 and
                 relay port 8443 raw TCP upstream.
  revert         Re-wrap original vendor DigiCert PEM with intretech_crc32 at
                 bumped versionCode (default 300003) and relay port 8443 raw TCP
                 upstream.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import logging
import os
import ssl
import struct
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from certs import ensure_certificates

CONFIG_DIR = Path(os.environ.get("OG_CONFIG", "/config"))
CERTS_DIR = CONFIG_DIR / "certs"
LOG_DIR = CONFIG_DIR / "logs"
HTTP_PORT = int(os.environ.get("OG_HTTP_PORT", "80"))
TLS_PORT = int(os.environ.get("OG_TLS_PORT", "8443"))
HTTPS_PASSTHROUGH_PORT = int(os.environ.get("OG_HTTPS_PASSTHROUGH_PORT", "443"))
API_PORT = int(os.environ.get("OG_API_PORT", "8099"))
HOSTNAME = "app5.aerogarden.com"
UPSTREAM_IP = os.environ.get("OG_UPSTREAM_IP", "104.18.2.133")

VALID_MODES = ("passthrough", "local", "capture-local", "stock-probe", "revert")
MODE = os.environ.get("OG_MODE", "passthrough").strip().lower()
if MODE not in VALID_MODES:
    raise ValueError(f"Invalid OG_MODE={MODE!r}; expected one of {VALID_MODES}")

_DEFAULT_VERSION_CODES = {
    "stock-probe": 300000,
    "capture-local": 300002,
    "passthrough": 300002,
    "local": 300002,
    "revert": 300003,
}
_env_ver = os.environ.get("OG_VERSION_CODE", "").strip()
VERSION_CODE = int(_env_ver) if _env_ver else _DEFAULT_VERSION_CODES[MODE]
VERSION_TAG = os.environ.get("OG_VERSION_TAG", "2041").strip() or "2041"

log = logging.getLogger("opengarden")


# ---------------------------------------------------------------------------
# Intretech 32-byte CA container framing
# ---------------------------------------------------------------------------

def intretech_crc32(data: bytes) -> int:
    """Bit-by-bit LSB-first CRC-32 with init=0, xorout=0, poly=0x04C11DB7."""
    crc = 0
    for b in data:
        crc ^= b
        for _ in range(8):
            if crc & 1:
                crc = (crc >> 1) ^ 0x04C11DB7
            else:
                crc >>= 1
    return crc


def wrap_ca_pem(
    pem_bytes: bytes, fw_module: str = "KFW", version_tag: str = "2041"
) -> bytes:
    """Wrap a CA PEM certificate in the 32-byte Intretech header."""
    pem_crlf = pem_bytes.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
    hdr = bytearray(32)
    struct.pack_into("<I", hdr, 0, len(pem_crlf))
    struct.pack_into("<I", hdr, 4, intretech_crc32(pem_crlf))
    hdr[8:12] = fw_module.upper().encode("ascii")[:3].ljust(4, b"\x00")
    hdr[12:16] = version_tag.encode("ascii")[:4].ljust(4, b"\x00")
    struct.pack_into("<I", hdr, 16, intretech_crc32(bytes(hdr[0:16])))
    return bytes(hdr) + pem_crlf


def _load_stock_ca(fw_module: str) -> bytes:
    mod_lower = fw_module.lower()
    candidates = [
        CONFIG_DIR / f"original-{mod_lower}.bin",
        CONFIG_DIR / "original-kfw.bin",
        CONFIG_DIR / "original-ca.bin",
    ]
    for path in candidates:
        if path.exists():
            return path.read_bytes()
    raise FileNotFoundError(
        f"Stock CA backup not found in {CONFIG_DIR} (checked {[p.name for p in candidates]})"
    )


def _get_wrapped_ca(fw_module: str) -> bytes:
    mod = (fw_module or "kfw").strip()[:3] or "kfw"
    if MODE == "stock-probe":
        return _load_stock_ca(mod)
    if MODE == "revert":
        stock_raw = _load_stock_ca(mod)
        return wrap_ca_pem(stock_raw[32:], mod, VERSION_TAG)
    pem = (CERTS_DIR / "ca.pem").read_bytes()
    return wrap_ca_pem(pem, mod, VERSION_TAG)


def _extract_fw_module(target: str) -> str:
    parsed = urlsplit(target)
    qs = parse_qs(parsed.query)
    if "fwModule" in qs and qs["fwModule"]:
        return qs["fwModule"][0][:3].lower() or "kfw"
    if "fileName" in qs and qs["fileName"]:
        fname = qs["fileName"][0].lower()
        if "mfw" in fname:
            return "mfw"
    return "kfw"


# ---------------------------------------------------------------------------
# HTTP server (port 80) — serves CA metadata and binary
# ---------------------------------------------------------------------------

async def handle_http(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
    """Handle one HTTP request from the garden."""
    peer = writer.get_extra_info("peername")
    try:
        request_line = await asyncio.wait_for(reader.readline(), timeout=10)
        if not request_line:
            return
        request_text = request_line.decode("ascii", errors="replace").strip()

        while True:
            line = await asyncio.wait_for(reader.readline(), timeout=5)
            if line in (b"\r\n", b"\n", b""):
                break

        parts = request_text.split()
        target = parts[1] if len(parts) >= 2 else "/"
        path = urlsplit(target).path
        fw_module = _extract_fw_module(target)

        if path == "/api/Admin/GetCA":
            await _serve_get_ca(writer, peer, request_text, fw_module)
        elif path == "/api/Admin/GetFile":
            await _serve_ca_file(writer, peer, request_text, fw_module)
        else:
            await _serve_404(writer, peer, request_text)
    except Exception as exc:
        log.warning("HTTP error from %s: %s", peer, exc)
    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except OSError:
            pass


async def _serve_get_ca(
    writer: asyncio.StreamWriter, peer: object, request_text: str, fw_module: str
):
    wrapped = _get_wrapped_ca(fw_module)
    mod_upper = fw_module.upper()
    mod_lower = fw_module.lower()
    body = json.dumps({
        "fw_url": (
            f"http://{HOSTNAME}/api/Admin/GetFile"
            f"?fileName=CA-{mod_upper}-{VERSION_TAG}.bin&fwModule={mod_lower}"
        ),
        "bwVersion": mod_upper,
        "deviceTypeValue": "CA",
        "pkgSize": len(wrapped),
        "versionCode": VERSION_CODE,
        "versionName": f"CA-V{VERSION_TAG}",
        "websocketHost": HOSTNAME,
        "websocketPort": TLS_PORT,
    })
    _write_http(writer, 200, "application/json; charset=utf-8", body.encode())
    await writer.drain()
    log.info(
        "HTTP %s | peer=%s mode=%s fwModule=%s versionCode=%d pkgSize=%d",
        request_text, peer, MODE, mod_lower, VERSION_CODE, len(wrapped),
    )


async def _serve_ca_file(
    writer: asyncio.StreamWriter, peer: object, request_text: str, fw_module: str
):
    wrapped = _get_wrapped_ca(fw_module)
    _write_http(writer, 200, "application/octet-stream", wrapped)
    await writer.drain()
    log.info(
        "HTTP %s | peer=%s mode=%s fwModule=%s versionCode=%d bytes=%d",
        request_text, peer, MODE, fw_module.lower(), VERSION_CODE, len(wrapped),
    )


async def _serve_404(writer: asyncio.StreamWriter, peer: object, request_text: str):
    _write_http(writer, 404, "text/plain", b"Not Found")
    await writer.drain()
    log.info("HTTP 404 %s | peer=%s", request_text, peer)


def _write_http(
    writer: asyncio.StreamWriter, status: int, content_type: str, body: bytes
):
    reason = "OK" if status == 200 else "Not Found"
    header = (
        f"HTTP/1.1 {status} {reason}\r\n"
        f"Content-Type: {content_type}\r\n"
        f"Content-Length: {len(body)}\r\n"
        f"Connection: close\r\n"
        f"\r\n"
    ).encode()
    writer.write(header + body)


# ---------------------------------------------------------------------------
# Helpers for stream relaying and packet logging
# ---------------------------------------------------------------------------

def _safe_preview(data: bytes, max_chars: int = 160) -> str:
    text = "".join(
        chr(b) if 32 <= b < 127 else f"\\x{b:02x}" for b in data[:max_chars]
    )
    if len(data) > max_chars:
        text += "..."
    return text


def _write_jsonl(fh, cid: int, direction: str, data: bytes) -> None:
    record = {
        "ts": time.time(),
        "iso": datetime.now(timezone.utc).isoformat(),
        "cid": cid,
        "dir": direction,
        "len": len(data),
        "hex": data.hex(),
        "ascii": "".join(chr(b) if 32 <= b < 127 else "." for b in data),
    }
    fh.write(json.dumps(record) + "\n")
    fh.flush()


async def _pipe_raw(
    reader: asyncio.StreamReader, writer: asyncio.StreamWriter
) -> None:
    try:
        while True:
            data = await reader.read(16384)
            if not data:
                break
            writer.write(data)
            await writer.drain()
    except (OSError, asyncio.CancelledError):
        pass
    finally:
        try:
            if writer.can_write_eof():
                writer.write_eof()
        except OSError:
            pass


async def _relay_raw_tcp(
    client_reader: asyncio.StreamReader,
    client_writer: asyncio.StreamWriter,
    upstream_port: int,
    label: str,
) -> None:
    peer = client_writer.get_extra_info("peername")
    up_writer: asyncio.StreamWriter | None = None
    try:
        up_reader, up_writer = await asyncio.wait_for(
            asyncio.open_connection(UPSTREAM_IP, upstream_port), timeout=10
        )
        t1 = asyncio.create_task(_pipe_raw(client_reader, up_writer))
        t2 = asyncio.create_task(_pipe_raw(up_reader, client_writer))
        await asyncio.gather(t1, t2, return_exceptions=True)
    except Exception as exc:
        log.warning("%s relay error for %s: %s", label, peer, exc)
    finally:
        for w in (client_writer, up_writer):
            if w is not None:
                w.close()
                try:
                    await w.wait_closed()
                except OSError:
                    pass


# ---------------------------------------------------------------------------
# Port 8443 handler (explicit start_tls for clear handshake diagnostics)
# ---------------------------------------------------------------------------

_tls_counter = 0
_https_counter = 0
_server_ssl_ctx: ssl.SSLContext | None = None


async def handle_8443(
    reader: asyncio.StreamReader, writer: asyncio.StreamWriter
) -> None:
    global _tls_counter
    _tls_counter += 1
    cid = _tls_counter
    peer = writer.get_extra_info("peername")
    log.info("TLS [%d] TCP connect from %s (mode=%s)", cid, peer, MODE)

    if MODE in ("stock-probe", "revert"):
        await _relay_raw_tcp(reader, writer, 8443, f"TLS[{cid}]")
        log.info("TLS [%d] raw relay closed", cid)
        return

    assert _server_ssl_ctx is not None
    try:
        await asyncio.wait_for(writer.start_tls(_server_ssl_ctx), timeout=15)
    except (ssl.SSLError, OSError, asyncio.TimeoutError) as exc:
        log.warning("TLS [%d] handshake FAILED from %s: %r", cid, peer, exc)
        writer.close()
        try:
            await writer.wait_closed()
        except OSError:
            pass
        return

    ssl_obj = writer.get_extra_info("ssl_object")
    tls_ver = ssl_obj.version() if ssl_obj else "unknown"
    cipher = ssl_obj.cipher() if ssl_obj else ("unknown", "", 0)
    log.info(
        "TLS [%d] handshake OK from %s (%s, %s)",
        cid, peer, tls_ver, cipher[0],
    )

    if MODE == "local":
        await _run_local_ws(cid, reader, writer)
        return

    ts_str = datetime.now().strftime("%Y%m%d_%H%M%S")
    prefix = "passthrough" if MODE == "passthrough" else "capture"
    log_path = LOG_DIR / f"{prefix}_{cid}_{ts_str}.jsonl"

    if MODE == "capture-local":
        await _run_capture_local(cid, reader, writer, log_path)
    else:
        await _run_passthrough(cid, reader, writer, log_path)


# ---------------------------------------------------------------------------
# Standalone offline WebSocket protocol handler (OG_MODE=local)
# ---------------------------------------------------------------------------

_WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
_PROTO_START = "&*#S#*&"
_PROTO_END = "&*#E#*&"
DEVICES: dict[str, dict] = {}


def _ws_accept(key: str) -> str:
    digest = hashlib.sha1((key.strip() + _WS_MAGIC).encode("ascii")).digest()
    return base64.b64encode(digest).decode("ascii")


def _ws_encode_frame(opcode: int, payload: bytes) -> bytes:
    b0 = 0x80 | (opcode & 0x0F)
    length = len(payload)
    if length < 126:
        return bytes([b0, length]) + payload
    if length < 65536:
        return struct.pack("!BBH", b0, 126, length) + payload
    return struct.pack("!BBQ", b0, 127, length) + payload


async def _ws_read_frame(
    reader: asyncio.StreamReader,
) -> tuple[int, bytes] | None:
    try:
        hdr = await reader.readexactly(2)
    except asyncio.IncompleteReadError:
        return None
    opcode = hdr[0] & 0x0F
    masked = (hdr[1] & 0x80) != 0
    length = hdr[1] & 0x7F
    if length == 126:
        length = struct.unpack("!H", await reader.readexactly(2))[0]
    elif length == 127:
        length = struct.unpack("!Q", await reader.readexactly(8))[0]
    mask = await reader.readexactly(4) if masked else b""
    payload = await reader.readexactly(length) if length > 0 else b""
    if masked and payload:
        payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
    return opcode, payload


def _wrap_proto(obj: dict) -> bytes:
    return f"{_PROTO_START}{json.dumps(obj, separators=(',', ':'))}{_PROTO_END}".encode(
        "utf-8"
    )


def _extract_proto_json(text: str) -> dict | None:
    start = text.find(_PROTO_START)
    if start == -1:
        return None
    body_start = start + len(_PROTO_START)
    end = text.find(_PROTO_END, body_start)
    if end == -1:
        return None
    try:
        return json.loads(text[body_start:end])
    except json.JSONDecodeError:
        return None


def _utc_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


async def _send_ws_frame(
    writer: asyncio.StreamWriter,
    opcode: int,
    payload: bytes,
    lock: asyncio.Lock | None = None,
) -> None:
    frame = _ws_encode_frame(opcode, payload)
    if lock is not None:
        async with lock:
            writer.write(frame)
            await writer.drain()
    else:
        writer.write(frame)
        await writer.drain()


async def _run_local_ws(
    cid: int, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
) -> None:
    mac: str | None = None
    prev_state_no_clock: dict | None = None
    try:
        req_line = await asyncio.wait_for(reader.readline(), timeout=15)
        if not req_line:
            return
        headers: dict[str, str] = {}
        while True:
            line = await asyncio.wait_for(reader.readline(), timeout=10)
            if line in (b"\r\n", b"\n", b""):
                break
            decoded = line.decode("ascii", errors="replace").strip()
            if ":" in decoded:
                k, v = decoded.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        ws_key = headers.get("sec-websocket-key")
        if not ws_key:
            log.warning("TLS [%d] missing Sec-WebSocket-Key", cid)
            return

        handshake_resp = (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {_ws_accept(ws_key)}\r\n"
            "Sec-WebSocket-Protocol: chat\r\n"
            "\r\n"
        ).encode("ascii")
        writer.write(handshake_resp + _ws_encode_frame(0x1, _wrap_proto({"command": 0})))
        await writer.drain()
        log.info("TLS [%d] LOCAL WebSocket upgraded", cid)

        while True:
            frame = await asyncio.wait_for(_ws_read_frame(reader), timeout=90)
            if frame is None:
                log.info("TLS [%d] LOCAL garden closed cleanly (mac=%s)", cid, mac)
                break
            opcode, payload = frame
            lock = DEVICES[mac]["write_lock"] if mac and mac in DEVICES else None

            if opcode == 0x8:
                await _send_ws_frame(writer, 0x8, payload[:2], lock)
                log.info("TLS [%d] LOCAL close frame (mac=%s)", cid, mac)
                break
            if opcode == 0x9:
                await _send_ws_frame(writer, 0xA, payload, lock)
                continue
            if opcode == 0xA:
                continue
            if opcode not in (0x1, 0x2):
                continue

            msg = _extract_proto_json(payload.decode("utf-8", errors="replace"))
            if msg is None:
                log.warning("TLS [%d] LOCAL unparsed frame: %r", cid, payload[:120])
                continue

            cmd = msg.get("command")
            msg_mac = str(msg.get("airGuid") or mac or "").upper()

            if cmd == 1:
                mac = msg_mac
                pull = msg.get("pullData") or {}
                existing = DEVICES.get(mac)
                write_lock = existing["write_lock"] if existing else asyncio.Lock()
                DEVICES[mac] = {
                    "mac": mac,
                    "connected": True,
                    "connected_at": time.time(),
                    "last_seen": time.time(),
                    "router_mac": pull.get("routerMac", ""),
                    "device_ip": pull.get("devRouterIP", ""),
                    "state": existing["state"] if existing else {},
                    "writer": writer,
                    "write_lock": write_lock,
                }
                log.info(
                    "TLS [%d] LOCAL auth MAC=%s ip=%s routerMac=%s",
                    cid, mac, DEVICES[mac]["device_ip"], DEVICES[mac]["router_mac"],
                )
                await _send_ws_frame(
                    writer,
                    0x1,
                    _wrap_proto({
                        "command": 1,
                        "updateDate": _utc_iso(),
                        "airGuid": mac,
                        "result": "authentication_right!",
                        "pullData": None,
                    }),
                    write_lock,
                )
            elif cmd == 2:
                if mac and mac in DEVICES:
                    DEVICES[mac]["last_seen"] = time.time()
                await _send_ws_frame(
                    writer,
                    0x1,
                    _wrap_proto({
                        "command": 2,
                        "updateDate": _utc_iso(),
                        "airGuid": msg_mac,
                        "result": {"message": ""},
                        "pullData": msg.get("pullData"),
                    }),
                    lock,
                )
            elif cmd == 6:
                pull = msg.get("pullData") or {}
                bw_ver = pull.get("bwVersion", "HW-V6.0")
                version_replies = [
                    {
                        "command": 6,
                        "updateDate": _utc_iso(),
                        "airGuid": msg_mac,
                        "result": {
                            "versionName": "SW-V0.01",
                            "versionCode": 1,
                            "fw_url": "",
                            "pkgSize": 0,
                            "deviceTypeValue": "Formal",
                            "bwVersion": bw_ver,
                        },
                        "pullData": {"bwVersion": bw_ver},
                    },
                    {
                        "command": 6,
                        "updateDate": _utc_iso(),
                        "airGuid": msg_mac,
                        "result": {
                            "versionName": "TU-V0.01",
                            "versionCode": 1,
                            "fw_url": "",
                            "pkgSize": 0,
                            "deviceTypeValue": "Tudan",
                            "bwVersion": bw_ver,
                        },
                        "pullData": {"bwVersion": bw_ver},
                    },
                    {
                        "command": 6,
                        "updateDate": _utc_iso(),
                        "airGuid": msg_mac,
                        "result": {
                            "versionName": "KFW-V0.47",
                            "versionCode": 47,
                            "fw_url": "",
                            "pkgSize": 0,
                            "deviceTypeValue": "Kfw",
                            "bwVersion": "",
                        },
                        "pullData": {"bwVersion": ""},
                    },
                ]
                for rep in version_replies:
                    await _send_ws_frame(writer, 0x1, _wrap_proto(rep), lock)
                log.info("TLS [%d] LOCAL version check answered (mac=%s)", cid, msg_mac)
            elif cmd == 3:
                ps = (msg.get("pullData") or {}).get("plantStatus")
                if isinstance(ps, dict) and mac and mac in DEVICES:
                    DEVICES[mac]["state"] = ps
                    DEVICES[mac]["last_seen"] = time.time()
                    cur_no_clock = {k: v for k, v in ps.items() if k != "clock"}
                    if prev_state_no_clock is None:
                        log.info(
                            "TLS [%d] LOCAL initial state (%s): lightStat=%s lightDimming=%s pumpStat=%s pumpLevel=%s",
                            cid, mac,
                            ps.get("lightStat"), ps.get("lightDimming"),
                            ps.get("pumpStat"), ps.get("pumpLevel"),
                        )
                        prev_state_no_clock = cur_no_clock
                    elif cur_no_clock != prev_state_no_clock:
                        diffs = {
                            k: (prev_state_no_clock.get(k), v)
                            for k, v in cur_no_clock.items()
                            if prev_state_no_clock.get(k) != v
                        }
                        log.info("TLS [%d] LOCAL state changed (%s): %s", cid, mac, diffs)
                        prev_state_no_clock = cur_no_clock
                await _send_ws_frame(writer, 0x1, _wrap_proto({"command": 3}), lock)
            elif cmd == 5:
                if mac and mac in DEVICES:
                    DEVICES[mac]["last_seen"] = time.time()
                await _send_ws_frame(
                    writer,
                    0x1,
                    _wrap_proto({
                        "command": 5,
                        "updateDate": _utc_iso(),
                        "airGuid": msg_mac,
                        "result": {"message": "airGuid_heartbeat"},
                        "pullData": None,
                    }),
                    lock,
                )
            else:
                log.info("TLS [%d] LOCAL unhandled command=%r msg=%s", cid, cmd, msg)
    except (asyncio.TimeoutError, asyncio.IncompleteReadError, OSError, ssl.SSLError) as exc:
        log.info("TLS [%d] LOCAL disconnected (mac=%s): %r", cid, mac, exc)
    finally:
        if mac and mac in DEVICES and DEVICES[mac].get("writer") is writer:
            DEVICES[mac]["connected"] = False
            DEVICES[mac]["writer"] = None
        writer.close()
        try:
            await writer.wait_closed()
        except OSError:
            pass


# ---------------------------------------------------------------------------
# Local REST API server (OG_API_PORT=8099, active in OG_MODE=local)
# ---------------------------------------------------------------------------

async def _write_json(
    writer: asyncio.StreamWriter, status: int, reason: str, obj: dict
) -> None:
    body = json.dumps(obj).encode("utf-8")
    header = (
        f"HTTP/1.1 {status} {reason}\r\n"
        f"Content-Type: application/json\r\n"
        f"Content-Length: {len(body)}\r\n"
        f"Connection: close\r\n"
        f"\r\n"
    ).encode("ascii")
    writer.write(header + body)
    await writer.drain()


async def handle_api(
    reader: asyncio.StreamReader, writer: asyncio.StreamWriter
) -> None:
    try:
        req_line = await asyncio.wait_for(reader.readline(), timeout=10)
        if not req_line:
            return
        parts = req_line.decode("ascii", errors="replace").strip().split()
        if len(parts) < 2:
            await _write_json(writer, 400, "Bad Request", {"ok": False, "error": "Malformed request"})
            return
        method, target = parts[0].upper(), parts[1]
        path = urlsplit(target).path

        headers: dict[str, str] = {}
        while True:
            line = await asyncio.wait_for(reader.readline(), timeout=5)
            if line in (b"\r\n", b"\n", b""):
                break
            decoded = line.decode("ascii", errors="replace").strip()
            if ":" in decoded:
                k, v = decoded.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        raw_body = b""
        if "content-length" in headers:
            clen = int(headers["content-length"])
            if clen > 0:
                raw_body = await asyncio.wait_for(reader.readexactly(clen), timeout=10)

        if method == "GET" and path == "/api/devices":
            public_devices = {
                m: {
                    k: d[k]
                    for k in (
                        "mac",
                        "connected",
                        "connected_at",
                        "last_seen",
                        "device_ip",
                        "router_mac",
                        "state",
                    )
                }
                for m, d in DEVICES.items()
            }
            await _write_json(writer, 200, "OK", {"devices": public_devices})
            return

        if method == "POST" and path.startswith("/api/devices/") and path.endswith("/control"):
            raw_mac = path[len("/api/devices/"):-len("/control")].strip("/")
            target_mac = unquote(raw_mac).upper()
            dev = DEVICES.get(target_mac)
            if not dev:
                await _write_json(
                    writer, 404, "Not Found", {"ok": False, "error": f"Unknown device {target_mac}"}
                )
                return
            if not dev["connected"] or dev["writer"] is None:
                await _write_json(
                    writer, 503, "Service Unavailable", {"ok": False, "error": f"Device {target_mac} offline"}
                )
                return
            try:
                body = json.loads(raw_body.decode("utf-8") or "{}")
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                await _write_json(writer, 400, "Bad Request", {"ok": False, "error": f"Invalid JSON: {exc}"})
                return
            if not isinstance(body, dict):
                await _write_json(writer, 400, "Bad Request", {"ok": False, "error": "JSON body must be an object"})
                return

            plant_config = {
                "airGuid": target_mac,
                "configID": 1,
                "chooseGarden": 0,
                **body,
            }
            cmd_msg = {
                "command": 2,
                "updateDate": _utc_iso(),
                "airGuid": target_mac,
                "result": {"plantConfig": plant_config},
            }
            await _send_ws_frame(dev["writer"], 0x1, _wrap_proto(cmd_msg), dev["write_lock"])
            log.info("API control -> %s: %s", target_mac, plant_config)
            await _write_json(writer, 200, "OK", {"ok": True, "sent": plant_config})
            return

        await _write_json(writer, 404, "Not Found", {"ok": False, "error": "Not found"})
    except Exception as exc:
        log.warning("API error: %r", exc)
    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except OSError:
            pass


async def _run_capture_local(
    cid: int,
    reader: asyncio.StreamReader,
    writer: asyncio.StreamWriter,
    log_path: Path,
) -> None:
    total = 0
    with open(log_path, "a", encoding="utf-8") as fh:
        try:
            while True:
                data = await asyncio.wait_for(reader.read(8192), timeout=60)
                if not data:
                    log.info("TLS [%d] garden closed cleanly", cid)
                    break
                total += len(data)
                _write_jsonl(fh, cid, "G->B", data)
                log.info(
                    "TLS [%d] G->B %dB (total %dB) hex=%s preview=%s",
                    cid, len(data), total,
                    data[:64].hex() + ("..." if len(data) > 64 else ""),
                    _safe_preview(data),
                )
        except asyncio.TimeoutError:
            log.info("TLS [%d] idle 60s, closing", cid)
        except (OSError, ssl.SSLError) as exc:
            log.info("TLS [%d] read error: %r", cid, exc)
        finally:
            writer.close()
            try:
                await writer.wait_closed()
            except OSError:
                pass
    log.info("TLS [%d] capture done — %dB, log %s", cid, total, log_path.name)


async def _run_passthrough(
    cid: int,
    garden_reader: asyncio.StreamReader,
    garden_writer: asyncio.StreamWriter,
    log_path: Path,
) -> None:
    up_ctx = ssl.create_default_context()
    up_writer: asyncio.StreamWriter | None = None
    try:
        up_reader, up_writer = await asyncio.wait_for(
            asyncio.open_connection(
                UPSTREAM_IP, 8443, ssl=up_ctx, server_hostname=HOSTNAME
            ),
            timeout=10,
        )
    except Exception as exc:
        log.warning("TLS [%d] upstream connect FAILED: %r", cid, exc)
        garden_writer.close()
        try:
            await garden_writer.wait_closed()
        except OSError:
            pass
        return

    log.info("TLS [%d] upstream connected (%s:8443)", cid, UPSTREAM_IP)
    totals = {"G->C": 0, "C->G": 0}

    with open(log_path, "a", encoding="utf-8") as fh:
        async def relay_logged(
            src: asyncio.StreamReader,
            dst: asyncio.StreamWriter,
            direction: str,
        ) -> None:
            try:
                while True:
                    data = await src.read(8192)
                    if not data:
                        log.info("TLS [%d] %s EOF", cid, direction)
                        break
                    totals[direction] += len(data)
                    _write_jsonl(fh, cid, direction, data)
                    log.info(
                        "TLS [%d] %s %dB hex=%s preview=%s",
                        cid, direction, len(data),
                        data[:64].hex() + ("..." if len(data) > 64 else ""),
                        _safe_preview(data),
                    )
                    dst.write(data)
                    await dst.drain()
            except (OSError, ssl.SSLError, asyncio.CancelledError) as exc:
                log.info("TLS [%d] %s stopped: %r", cid, direction, exc)

        t_up = asyncio.create_task(relay_logged(garden_reader, up_writer, "G->C"))
        t_down = asyncio.create_task(relay_logged(up_reader, garden_writer, "C->G"))
        done, pending = await asyncio.wait(
            {t_up, t_down}, return_when=asyncio.FIRST_COMPLETED
        )
        for task in pending:
            task.cancel()
        await asyncio.gather(*done, *pending, return_exceptions=True)

    for w in (garden_writer, up_writer):
        if w is not None:
            w.close()
            try:
                await w.wait_closed()
            except OSError:
                pass
    log.info(
        "TLS [%d] passthrough done — G->C=%dB C->G=%dB, log %s",
        cid, totals["G->C"], totals["C->G"], log_path.name,
    )


async def handle_443(
    reader: asyncio.StreamReader, writer: asyncio.StreamWriter
) -> None:
    global _https_counter
    _https_counter += 1
    cid = _https_counter
    peer = writer.get_extra_info("peername")
    log.info("HTTPS [%d] raw passthrough from %s -> %s:443", cid, peer, UPSTREAM_IP)
    await _relay_raw_tcp(reader, writer, 443, f"HTTPS[{cid}]")


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def _configure_logging() -> None:
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    fmt = logging.Formatter(
        "%(asctime)s %(levelname)s %(message)s", datefmt="%H:%M:%S"
    )
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    root.handlers.clear()

    sh = logging.StreamHandler(sys.stdout)
    sh.setFormatter(fmt)
    fh = logging.FileHandler(LOG_DIR / "bridge.log", encoding="utf-8")
    fh.setFormatter(fmt)
    root.addHandler(sh)
    root.addHandler(fh)


async def main() -> None:
    global _server_ssl_ctx
    _configure_logging()

    _, cert_path, key_path = ensure_certificates(CERTS_DIR, HOSTNAME)
    log.info("Certificates ready in %s", CERTS_DIR)

    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(str(cert_path), str(key_path))
    ctx.set_ciphers(
        "AES128-SHA:AES256-SHA:AES128-SHA256:AES256-SHA256:DEFAULT:@SECLEVEL=0"
    )
    ctx.minimum_version = ssl.TLSVersion.TLSv1
    ctx.maximum_version = ssl.TLSVersion.TLSv1_2
    _server_ssl_ctx = ctx

    http_srv = await asyncio.start_server(handle_http, "0.0.0.0", HTTP_PORT)
    tls_srv = await asyncio.start_server(handle_8443, "0.0.0.0", TLS_PORT)
    servers = [http_srv, tls_srv]

    if HTTPS_PASSTHROUGH_PORT > 0:
        https_srv = await asyncio.start_server(
            handle_443, "0.0.0.0", HTTPS_PASSTHROUGH_PORT
        )
        servers.append(https_srv)

    if MODE == "local" and API_PORT > 0:
        api_srv = await asyncio.start_server(handle_api, "0.0.0.0", API_PORT)
        servers.append(api_srv)

    log.info("OpenGarden bridge (Phase 1b) mode=%s versionCode=%d", MODE, VERSION_CODE)
    log.info("  HTTP  :%d  (CA distribution)", HTTP_PORT)
    log.info("  TLS   :%d  (garden connection)", TLS_PORT)
    if MODE == "local" and API_PORT > 0:
        log.info("  API   :%d  (local REST API)", API_PORT)
    if HTTPS_PASSTHROUGH_PORT > 0:
        log.info(
            "  HTTPS :%d  (raw TCP passthrough -> %s:443)",
            HTTPS_PASSTHROUGH_PORT, UPSTREAM_IP,
        )
    log.info("  Logs  %s", LOG_DIR)

    await asyncio.gather(*(s.serve_forever() for s in servers))


if __name__ == "__main__":
    asyncio.run(main())
