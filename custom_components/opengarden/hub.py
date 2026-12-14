"""In-process local TLS WebSocket hub and HTTP CA distribution for OpenGarden."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import logging
import ssl
import struct
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_track_time_change
from homeassistant.util import dt as dt_util

from .certs import STOCK_DIGICERT_G2_PEM, ensure_certificates, wrap_ca_pem
from .const import (
    DEFAULT_VERSION_TAG,
    DOMAIN,
    HOSTNAME,
    HTTP_MODE_AUTO,
    HTTP_MODE_DISABLED,
    HTTP_MODE_HA_HTTP,
    HTTP_MODE_STANDALONE,
    SIGNAL_DEVICE_NEW,
    SIGNAL_DEVICE_UPDATE,
    clock_drift_seconds,
    decode_clock,
    encode_clock,
)

_LOGGER = logging.getLogger(__name__)

_WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
_PROTO_START = "&*#S#*&"
_PROTO_END = "&*#E#*&"

_CLOCK_DRIFT_THRESHOLD_S = 60
_CLOCK_RETRY_INTERVAL_S = 15.0
_CLOCK_BACKOFF_INTERVAL_S = 600.0
_CLOCK_MAX_FAST_ATTEMPTS = 3
_DAILY_SYNC_HOUR = 3
_DAILY_SYNC_MINUTE = 5

# The garden's only pump command is a test run ({"pumpTest": 1}) that stops by
# itself about 60 s later; sending it again restarts that timer (measured live).
# A held "on" re-sends it before the run ends.
PUMP_TEST_RUN_S = 65.0
_PUMP_KEEPALIVE_S = 40.0


@dataclass
class OpenGardenDevice:
    """Live state and connection handle for one AeroGarden unit."""

    mac: str
    connected: bool = False
    last_seen: float = 0.0
    device_ip: str = ""
    router_mac: str = ""
    state: dict[str, Any] = field(default_factory=dict)
    last_nonzero_dimming: int = 100
    last_clock_sync: float = 0.0
    clock_sync_attempts: int = 0
    writer: asyncio.StreamWriter | None = None
    write_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    pump_on: bool = False
    pump_test_sent: float = 0.0
    pump_task: asyncio.Task[None] | None = None

    @property
    def low_water(self) -> bool:
        return bool(self.state) and int(self.state.get("pumpLevel") or 0) == 0

    @property
    def pump_finishing(self) -> bool:
        """Manual pump was switched off but its last test run has not timed out."""
        return (
            not self.pump_on
            and int(self.state.get("pumpStat") or 0) == 1
            and time.monotonic() - self.pump_test_sent < PUMP_TEST_RUN_S
        )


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


def _wrap_proto(obj: dict[str, Any]) -> bytes:
    return f"{_PROTO_START}{json.dumps(obj, separators=(',', ':'))}{_PROTO_END}".encode(
        "utf-8"
    )


def _extract_proto_json(text: str) -> dict[str, Any] | None:
    start = text.find(_PROTO_START)
    if start == -1:
        return None
    body_start = start + len(_PROTO_START)
    end = text.find(_PROTO_END, body_start)
    if end == -1:
        return None
    try:
        parsed = json.loads(text[body_start:end])
    except json.JSONDecodeError:
        return None
    return parsed if isinstance(parsed, dict) else None


def _utc_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _build_ssl_context(cert_path: Path, key_path: Path) -> ssl.SSLContext:
    """Create and configure the server SSLContext (safe to run in executor)."""
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(str(cert_path), str(key_path))
    ctx.set_ciphers(
        "AES128-SHA:AES256-SHA:AES128-SHA256:AES256-SHA256:DEFAULT:@SECLEVEL=0"
    )
    # Match TLS 1.2 because Intretech Wi-Fi firmware connects with TLS 1.2 + RSA ciphers.
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.maximum_version = ssl.TLSVersion.TLSv1_2
    return ctx


class OpenGardenGetCAView(HomeAssistantView):
    """Unauthenticated HTTP view serving /api/Admin/GetCA on HA's port 80."""

    url = "/api/Admin/GetCA"
    name = "api:opengarden:get_ca"
    requires_auth = False

    async def get(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        hub: OpenGardenHub | None = hass.data.get(DOMAIN, {}).get("active_hub")
        if hub is None:
            return web.Response(status=503, text="OpenGarden not active")
        fw_module = request.query.get("fwModule", "kfw")
        return web.json_response(hub.get_ca_metadata(fw_module))


class OpenGardenGetFileView(HomeAssistantView):
    """Unauthenticated HTTP view serving /api/Admin/GetFile on HA's port 80."""

    url = "/api/Admin/GetFile"
    name = "api:opengarden:get_file"
    requires_auth = False

    async def get(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        hub: OpenGardenHub | None = hass.data.get(DOMAIN, {}).get("active_hub")
        if hub is None:
            return web.Response(status=503, text="OpenGarden not active")
        fw_module = request.query.get("fwModule") or (
            "mfw" if "mfw" in request.query.get("fileName", "").lower() else "kfw"
        )
        payload = hub.get_wrapped_ca(fw_module)
        return web.Response(
            body=payload,
            content_type="application/octet-stream",
            headers={"Content-Length": str(len(payload))},
        )


class OpenGardenHub:
    """Manages local CA distribution, TLS WebSocket sessions, and device registry."""

    def __init__(
        self,
        hass: HomeAssistant,
        *,
        tls_port: int,
        http_mode: str,
        http_port: int,
        version_code: int,
        revert_stock_ca: bool,
    ) -> None:
        self.hass = hass
        self.tls_port = tls_port
        self.http_mode = http_mode
        self.http_port = http_port
        self.version_code = version_code
        self.revert_stock_ca = revert_stock_ca

        self.certs_dir = Path(hass.config.path(".storage", "opengarden_certs"))
        self._ca_pem: bytes = b""
        self._ssl_ctx: ssl.SSLContext | None = None
        self._tls_server: asyncio.Server | None = None
        self._http_server: asyncio.Server | None = None
        self._active_tasks: set[asyncio.Task[Any]] = set()
        self._unsub_daily_sync: CALLBACK_TYPE | None = None

        self.devices: dict[str, OpenGardenDevice] = {}
        self.using_ha_http = False

    @property
    def effective_version_code(self) -> int:
        return self.version_code + 1 if self.revert_stock_ca else self.version_code

    def get_wrapped_ca(self, fw_module: str = "kfw") -> bytes:
        mod = (fw_module or "kfw").strip()[:3] or "kfw"
        pem = STOCK_DIGICERT_G2_PEM if self.revert_stock_ca else self._ca_pem
        return wrap_ca_pem(pem, mod, DEFAULT_VERSION_TAG)

    def get_ca_metadata(self, fw_module: str = "kfw") -> dict[str, Any]:
        mod = (fw_module or "kfw").strip()[:3] or "kfw"
        mod_upper = mod.upper()
        mod_lower = mod.lower()
        wrapped = self.get_wrapped_ca(mod_lower)
        return {
            "fw_url": (
                f"http://{HOSTNAME}/api/Admin/GetFile"
                f"?fileName=CA-{mod_upper}-{DEFAULT_VERSION_TAG}.bin&fwModule={mod_lower}"
            ),
            "bwVersion": mod_upper,
            "deviceTypeValue": "CA",
            "pkgSize": len(wrapped),
            "versionCode": self.effective_version_code,
            "versionName": f"CA-V{DEFAULT_VERSION_TAG}",
            "websocketHost": HOSTNAME,
            "websocketPort": self.tls_port,
        }

    async def async_start(self) -> None:
        """Prepare certificates in executor and bind HTTP/TLS listeners."""
        def _prepare() -> tuple[bytes, ssl.SSLContext]:
            ca_path, srv_path, key_path = ensure_certificates(self.certs_dir, HOSTNAME)
            return ca_path.read_bytes(), _build_ssl_context(srv_path, key_path)

        self._ca_pem, self._ssl_ctx = await self.hass.async_add_executor_job(_prepare)

        domain_data = self.hass.data.setdefault(DOMAIN, {})
        domain_data["active_hub"] = self

        ha_http_port = getattr(self.hass.http, "server_port", None)
        ha_http_ssl = getattr(self.hass.http, "ssl_certificate", None)
        can_use_ha_http = ha_http_port == self.http_port and ha_http_ssl is None

        if self.http_mode == HTTP_MODE_HA_HTTP or (
            self.http_mode == HTTP_MODE_AUTO and can_use_ha_http
        ):
            self.using_ha_http = True
            if not domain_data.get("views_registered"):
                self.hass.http.register_view(OpenGardenGetCAView())
                self.hass.http.register_view(OpenGardenGetFileView())
                domain_data["views_registered"] = True
            _LOGGER.info(
                "OpenGarden serving GetCA/GetFile on Home Assistant HTTP port %s",
                ha_http_port,
            )
        elif self.http_mode != HTTP_MODE_DISABLED:
            try:
                self._http_server = await asyncio.start_server(
                    self._handle_standalone_http, "0.0.0.0", self.http_port
                )
                _LOGGER.info(
                    "OpenGarden standalone HTTP CA server listening on port %s",
                    self.http_port,
                )
            except OSError as exc:
                _LOGGER.warning(
                    "OpenGarden could not bind standalone HTTP port %s (%s); "
                    "TLS server will still run on port %s",
                    self.http_port,
                    exc,
                    self.tls_port,
                )

        self._tls_server = await asyncio.start_server(
            self._spawn_tls_client, "0.0.0.0", self.tls_port
        )
        # 03:05 local time runs once daily even across 02:00 DST shifts.
        self._unsub_daily_sync = async_track_time_change(
            self.hass,
            self._async_daily_clock_sync,
            hour=_DAILY_SYNC_HOUR,
            minute=_DAILY_SYNC_MINUTE,
            second=0,
        )
        _LOGGER.info(
            "OpenGarden TLS WebSocket hub listening on port %s (versionCode=%s, revert_stock=%s)",
            self.tls_port,
            self.effective_version_code,
            self.revert_stock_ca,
        )

    def seed_device(self, mac: str) -> None:
        """Pre-register a previously known garden MAC before it reconnects."""
        norm = mac.upper()
        if norm not in self.devices:
            self.devices[norm] = OpenGardenDevice(mac=norm)

    async def async_stop(self) -> None:
        """Tear down listeners and connected garden sessions without blocking."""
        if self._unsub_daily_sync is not None:
            self._unsub_daily_sync()
            self._unsub_daily_sync = None

        domain_data = self.hass.data.get(DOMAIN)
        if domain_data and domain_data.get("active_hub") is self:
            domain_data["active_hub"] = None

        servers = [s for s in (self._tls_server, self._http_server) if s is not None]
        for srv in servers:
            srv.close()

        for dev in self.devices.values():
            if dev.writer is not None:
                dev.writer.close()
                dev.writer = None
            dev.connected = False

        tasks = list(self._active_tasks)
        for task in tasks:
            task.cancel()
        if tasks:
            try:
                await asyncio.wait_for(
                    asyncio.gather(*tasks, return_exceptions=True), timeout=3.0
                )
            except TimeoutError:
                pass
        self._active_tasks.clear()

        for srv in servers:
            try:
                await asyncio.wait_for(srv.wait_closed(), timeout=3.0)
            except TimeoutError:
                pass
        self._tls_server = None
        self._http_server = None

    async def async_send_control(self, mac: str, payload: dict[str, Any]) -> None:
        """Push a partial plantConfig command frame to a connected garden."""
        dev = self.devices.get(mac.upper())
        if dev is None or not dev.connected or dev.writer is None:
            raise RuntimeError(f"OpenGarden device {mac} is not connected")
        plant_config: dict[str, Any] = {
            "airGuid": dev.mac,
            "configID": 1,
            "chooseGarden": dev.state.get("chooseGarden", 0),
            **payload,
        }
        msg = {
            "command": 2,
            "updateDate": _utc_iso(),
            "airGuid": dev.mac,
            "result": {"plantConfig": plant_config},
        }
        await self._send_ws_frame(dev.writer, 0x1, _wrap_proto(msg), dev.write_lock)

    async def async_set_pump(self, mac: str, on: bool) -> None:
        """Hold the pump on (re-sending test runs) or release it, schedule untouched."""
        dev = self.devices.get(mac.upper())
        if dev is None:
            raise RuntimeError(f"OpenGarden device {mac} is not connected")
        if not on:
            self._release_pump(dev)
            return
        if dev.low_water:
            raise HomeAssistantError("Water is low: refill the garden before running the pump")
        await self._async_pump_test(dev)
        dev.pump_on = True
        if dev.pump_task is None or dev.pump_task.done():
            dev.pump_task = self.hass.async_create_background_task(
                self._async_pump_keepalive(dev), "opengarden_pump_keepalive"
            )
            self._active_tasks.add(dev.pump_task)
            dev.pump_task.add_done_callback(self._active_tasks.discard)
        async_dispatcher_send(self.hass, f"{SIGNAL_DEVICE_UPDATE}_{dev.mac}")

    async def _async_pump_test(self, dev: OpenGardenDevice) -> None:
        await self.async_send_control(dev.mac, {"pumpTest": 1})
        dev.pump_test_sent = time.monotonic()

    async def _async_pump_keepalive(self, dev: OpenGardenDevice) -> None:
        while True:
            await asyncio.sleep(_PUMP_KEEPALIVE_S)
            if not dev.pump_on:
                return
            if dev.low_water:
                _LOGGER.warning("OpenGarden %s: water is low, switching the pump off", dev.mac)
                break
            try:
                await self._async_pump_test(dev)
            except (OSError, RuntimeError) as exc:
                _LOGGER.debug("OpenGarden %s: pump keepalive stopped: %s", dev.mac, exc)
                break
        self._release_pump(dev)

    @callback
    def _release_pump(self, dev: OpenGardenDevice) -> None:
        if dev.pump_task is not None and dev.pump_task is not asyncio.current_task():
            dev.pump_task.cancel()
        dev.pump_task = None
        if dev.pump_on:
            dev.pump_on = False
            async_dispatcher_send(self.hass, f"{SIGNAL_DEVICE_UPDATE}_{dev.mac}")

    async def async_sync_clock(self, mac: str) -> datetime:
        """Sync a connected garden's RTC clock to Home Assistant's local time."""
        now = dt_util.now()
        await self.async_send_control(
            mac, {"clock": encode_clock(now.hour, now.minute, now.second)}
        )
        if dev := self.devices.get(mac.upper()):
            dev.last_clock_sync = time.monotonic()
        return now

    async def _async_maybe_auto_sync_clock(
        self,
        dev: OpenGardenDevice,
        writer: asyncio.StreamWriter,
        *,
        force: bool,
    ) -> None:
        """Auto-sync clock on connect or when reported clock drifts past threshold."""
        if dev.writer is not writer or not dev.connected:
            return

        now = dt_util.now()
        raw_clock = dev.state.get("clock")
        drift = clock_drift_seconds(raw_clock, now)

        if not force:
            if drift is None or drift <= _CLOCK_DRIFT_THRESHOLD_S:
                dev.clock_sync_attempts = 0
                return
            elapsed = time.monotonic() - dev.last_clock_sync
            cooldown = (
                _CLOCK_RETRY_INTERVAL_S
                if dev.clock_sync_attempts < _CLOCK_MAX_FAST_ATTEMPTS
                else _CLOCK_BACKOFF_INTERVAL_S
            )
            if elapsed < cooldown:
                return

        reason = "connect" if force else f"drift {drift}s"
        dev.clock_sync_attempts += 1
        synced_at = await self.async_sync_clock(dev.mac)
        _LOGGER.info(
            "OpenGarden auto-synced clock for %s (%s): %s -> %02d:%02d:%02d",
            dev.mac,
            reason,
            decode_clock(raw_clock) or "unknown",
            synced_at.hour,
            synced_at.minute,
            synced_at.second,
        )

    async def _async_daily_clock_sync(self, _now: datetime) -> None:
        """Sync the RTC clock of every connected garden once per day."""
        for dev in list(self.devices.values()):
            if not dev.connected or dev.writer is None:
                continue
            raw_clock = dev.state.get("clock")
            try:
                synced_at = await self.async_sync_clock(dev.mac)
            except (OSError, RuntimeError) as exc:
                _LOGGER.debug(
                    "OpenGarden daily clock sync skipped for %s: %s", dev.mac, exc
                )
                continue
            _LOGGER.info(
                "OpenGarden auto-synced clock for %s (daily): %s -> %02d:%02d:%02d",
                dev.mac,
                decode_clock(raw_clock) or "unknown",
                synced_at.hour,
                synced_at.minute,
                synced_at.second,
            )

    async def _handle_standalone_http(
        self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        try:
            req_line = await asyncio.wait_for(reader.readline(), timeout=10)
            if not req_line:
                return
            while True:
                line = await asyncio.wait_for(reader.readline(), timeout=5)
                if line in (b"\r\n", b"\n", b""):
                    break
            parts = req_line.decode("ascii", errors="replace").strip().split()
            target = parts[1] if len(parts) >= 2 else "/"
            parsed = urlsplit(target)
            qs = parse_qs(parsed.query)
            fw_module = qs["fwModule"][0] if qs.get("fwModule") else "kfw"

            if parsed.path == "/api/Admin/GetCA":
                body = json.dumps(self.get_ca_metadata(fw_module)).encode("utf-8")
                self._write_raw_http(writer, 200, "application/json; charset=utf-8", body)
            elif parsed.path == "/api/Admin/GetFile":
                if "fwModule" not in qs and "mfw" in target.lower():
                    fw_module = "mfw"
                body = self.get_wrapped_ca(fw_module)
                self._write_raw_http(writer, 200, "application/octet-stream", body)
            else:
                self._write_raw_http(writer, 404, "text/plain", b"Not Found")
            await writer.drain()
        except Exception as exc:  # noqa: BLE001
            _LOGGER.debug("Standalone HTTP error: %s", exc)
        finally:
            writer.close()
            try:
                await writer.wait_closed()
            except OSError:
                pass

    @staticmethod
    def _write_raw_http(
        writer: asyncio.StreamWriter, status: int, content_type: str, body: bytes
    ) -> None:
        reason = "OK" if status == 200 else "Not Found"
        header = (
            f"HTTP/1.1 {status} {reason}\r\n"
            f"Content-Type: {content_type}\r\n"
            f"Content-Length: {len(body)}\r\n"
            f"Connection: close\r\n"
            f"\r\n"
        ).encode("ascii")
        writer.write(header + body)

    def _spawn_tls_client(
        self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        # Long-lived client session: a background task is not startup work.
        task = self.hass.async_create_background_task(
            self._handle_tls_client(reader, writer), "opengarden_tls_client"
        )
        self._active_tasks.add(task)
        task.add_done_callback(self._active_tasks.discard)

    async def _send_ws_frame(
        self,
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

    async def _handle_tls_client(
        self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        assert self._ssl_ctx is not None
        peer = writer.get_extra_info("peername")
        mac: str | None = None
        needs_connect_sync = True
        try:
            await asyncio.wait_for(writer.start_tls(self._ssl_ctx), timeout=15)
        except (ssl.SSLError, OSError, asyncio.TimeoutError) as exc:
            if isinstance(exc, ssl.SSLError) and "UNKNOWN_CA" in str(exc):
                _LOGGER.info(
                    "Garden at %s has not fetched local CA yet; waiting for GetCA",
                    peer,
                )
            else:
                _LOGGER.warning("OpenGarden TLS handshake failed from %s: %r", peer, exc)
            writer.close()
            return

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
                _LOGGER.debug("OpenGarden non-WebSocket connection from %s", peer)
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

            while True:
                frame = await asyncio.wait_for(_ws_read_frame(reader), timeout=90)
                if frame is None:
                    break
                opcode, payload = frame
                dev = self.devices.get(mac) if mac else None
                lock = dev.write_lock if dev else None

                if opcode == 0x8:
                    await self._send_ws_frame(writer, 0x8, payload[:2], lock)
                    break
                if opcode == 0x9:
                    await self._send_ws_frame(writer, 0xA, payload, lock)
                    continue
                if opcode == 0xA or opcode not in (0x1, 0x2):
                    continue

                msg = _extract_proto_json(payload.decode("utf-8", errors="replace"))
                if msg is None:
                    continue

                cmd = msg.get("command")
                msg_mac = str(msg.get("airGuid") or mac or "").upper()

                if cmd == 1:
                    if not msg_mac:
                        continue
                    mac = msg_mac
                    pull = msg.get("pullData") or {}
                    is_new = mac not in self.devices
                    if is_new:
                        self.devices[mac] = OpenGardenDevice(mac=mac)
                    dev = self.devices[mac]
                    old_writer = dev.writer
                    dev.connected = True
                    # A new session usually means the garden rebooted: what it
                    # reported before is stale until its first plantStatus.
                    dev.state = {}
                    dev.last_seen = time.time()
                    dev.clock_sync_attempts = 0
                    self._release_pump(dev)
                    dev.last_clock_sync = 0.0
                    dev.router_mac = str(pull.get("routerMac") or dev.router_mac)
                    dev.device_ip = str(
                        pull.get("devRouterIP")
                        or (peer[0] if isinstance(peer, tuple) and peer else dev.device_ip)
                    )
                    dev.writer = writer
                    if old_writer is not None and old_writer is not writer:
                        old_writer.close()
                    needs_connect_sync = True

                    await self._send_ws_frame(
                        writer,
                        0x1,
                        _wrap_proto({
                            "command": 1,
                            "updateDate": _utc_iso(),
                            "airGuid": mac,
                            "result": "authentication_right!",
                            "pullData": None,
                        }),
                        dev.write_lock,
                    )
                    _LOGGER.info("OpenGarden connected: %s (%s)", mac, dev.device_ip)
                    if is_new:
                        async_dispatcher_send(self.hass, SIGNAL_DEVICE_NEW, mac)
                    else:
                        async_dispatcher_send(self.hass, f"{SIGNAL_DEVICE_UPDATE}_{mac}")

                elif cmd == 2:
                    if dev:
                        dev.last_seen = time.time()
                    await self._send_ws_frame(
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
                    for rep in (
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
                    ):
                        await self._send_ws_frame(writer, 0x1, _wrap_proto(rep), lock)

                elif cmd == 3:
                    ps = (msg.get("pullData") or {}).get("plantStatus")
                    if isinstance(ps, dict) and dev:
                        dev.state = ps
                        dev.last_seen = time.time()
                        dim = ps.get("lightDimming")
                        if isinstance(dim, int) and dim > 0:
                            dev.last_nonzero_dimming = dim
                        async_dispatcher_send(self.hass, f"{SIGNAL_DEVICE_UPDATE}_{mac}")
                    await self._send_ws_frame(writer, 0x1, _wrap_proto({"command": 3}), lock)
                    if isinstance(ps, dict) and dev:
                        force_sync = needs_connect_sync
                        needs_connect_sync = False
                        await self._async_maybe_auto_sync_clock(
                            dev, writer, force=force_sync
                        )

                elif cmd == 5:
                    if dev:
                        dev.last_seen = time.time()
                    await self._send_ws_frame(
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

        except (
            asyncio.CancelledError,
            asyncio.TimeoutError,
            asyncio.IncompleteReadError,
            OSError,
            ssl.SSLError,
        ) as exc:
            _LOGGER.debug("OpenGarden session %s ended: %r", mac or peer, exc)
        finally:
            if mac and (dev := self.devices.get(mac)) and dev.writer is writer:
                self._release_pump(dev)
                dev.connected = False
                dev.writer = None
                async_dispatcher_send(self.hass, f"{SIGNAL_DEVICE_UPDATE}_{mac}")
                _LOGGER.info("OpenGarden disconnected: %s", mac)
            writer.close()
            try:
                await writer.wait_closed()
            except OSError:
                pass
