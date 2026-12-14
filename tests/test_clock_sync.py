"""Tests for OpenGarden automatic clock sync (connect, drift, and daily schedule)."""

from __future__ import annotations

import asyncio
import tempfile
import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

from homeassistant.core import HomeAssistant

from custom_components.opengarden.const import clock_drift_seconds, encode_clock
from custom_components.opengarden.hub import (
    OpenGardenDevice,
    OpenGardenHub,
    _extract_proto_json,
    _ws_read_frame,
    _wrap_proto,
)


def _client_frame(obj: dict) -> bytes:
    """Encode a masked client->server RFC 6455 text frame."""
    payload = _wrap_proto(obj)
    mask = b"\x11\x22\x33\x44"
    masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
    length = len(payload)
    if length < 126:
        hdr = bytes([0x81, 0x80 | length])
    else:
        hdr = bytes([0x81, 0x80 | 126]) + length.to_bytes(2, "big")
    return hdr + mask + masked


class _FakeWriter:
    """Minimal StreamWriter stand-in that captures written bytes."""

    def __init__(self, peer: tuple[str, int] = ("192.168.1.82", 51234)) -> None:
        self._peer = peer
        self.buffer = bytearray()
        self.closed = False

    def get_extra_info(self, name: str, default=None):
        return self._peer if name == "peername" else default

    async def start_tls(self, _ctx) -> None:
        return None

    def write(self, data: bytes) -> None:
        self.buffer.extend(data)

    async def drain(self) -> None:
        return None

    def close(self) -> None:
        self.closed = True

    async def wait_closed(self) -> None:
        return None


async def _decode_sent_messages(raw: bytes) -> list[dict]:
    """Strip HTTP 101 response headers (if present) and decode all server WS JSON frames."""
    sep = raw.find(b"\r\n\r\n")
    body = raw[sep + 4 :] if sep != -1 and raw.startswith(b"HTTP/1.1 101") else raw
    reader = asyncio.StreamReader()
    reader.feed_data(body)
    reader.feed_eof()
    messages: list[dict] = []
    while True:
        frame = await _ws_read_frame(reader)
        if frame is None:
            break
        opcode, payload = frame
        if opcode == 0x1:
            parsed = _extract_proto_json(payload.decode("utf-8"))
            if parsed is not None:
                messages.append(parsed)
    return messages


class ClockDriftMathTests(unittest.TestCase):
    def test_circular_midnight_wraparound_and_invalid(self):
        t_after = datetime(2026, 12, 7, 0, 0, 2, tzinfo=timezone.utc)
        t_before = datetime(2026, 12, 7, 23, 59, 59, tzinfo=timezone.utc)
        self.assertEqual(clock_drift_seconds(encode_clock(23, 59, 59), t_after), 3)
        self.assertEqual(clock_drift_seconds(encode_clock(0, 0, 2), t_before), 3)
        self.assertEqual(clock_drift_seconds(encode_clock(0, 0, 2), t_after), 0)
        self.assertEqual(clock_drift_seconds(encode_clock(12, 0, 2), t_after), 43200)
        self.assertIsNone(clock_drift_seconds(None, t_after))
        self.assertIsNone(clock_drift_seconds("zzzzzz", t_after))
        self.assertIsNone(clock_drift_seconds("180000", t_after))  # 0x18 == 24 invalid hour


class AvailabilityTests(unittest.IsolatedAsyncioTestCase):
    async def test_entities_unavailable_until_first_plant_status(self):
        """A fresh session must not report made-up or pre-reboot readings."""
        from custom_components.opengarden.binary_sensor import (
            _BINARY_SENSORS,
            OpenGardenConnectedSensor,
            OpenGardenStateBinarySensor,
        )

        mac = "AABBCCDDEEFF"
        with tempfile.TemporaryDirectory() as config_dir:
            hass = HomeAssistant(config_dir)
            hub = OpenGardenHub(
                hass, tls_port=0, http_mode="disabled", http_port=0,
                version_code=1, revert_stock_ca=False,
            )
            hub._ssl_ctx = MagicMock()
            hub.devices[mac] = OpenGardenDevice(
                mac=mac, state={"pumpLevel": 1, "lightDimming": 80}
            )
            low_water = OpenGardenStateBinarySensor(hub, mac, _BINARY_SENSORS[0])
            connected = OpenGardenConnectedSensor(hub, mac)
            seen: list[tuple[bool, bool, bool]] = []

            reader = asyncio.StreamReader()
            reader.feed_data(
                b"GET / HTTP/1.1\r\n"
                b"Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n"
            )
            reader.feed_data(_client_frame({"command": 1, "airGuid": mac, "pullData": {}}))
            reader.feed_data(_client_frame({"command": 5, "airGuid": mac}))
            reader.feed_data(
                _client_frame(
                    {
                        "command": 3,
                        "airGuid": mac,
                        "pullData": {"plantStatus": {"pumpLevel": 1, "clock": "0b252e"}},
                    }
                )
            )
            reader.feed_data(_client_frame({"command": 5, "airGuid": mac}))
            reader.feed_eof()

            real_send = hub._send_ws_frame

            async def _spy(writer, opcode, payload, lock=None):
                if b"airGuid_heartbeat" in payload:
                    seen.append((connected.is_on, low_water.available, bool(hub.devices[mac].state)))
                await real_send(writer, opcode, payload, lock)

            hub._send_ws_frame = _spy  # type: ignore[method-assign]
            with patch(
                "custom_components.opengarden.hub.dt_util.now",
                return_value=datetime(2026, 12, 7, 11, 37, 46, tzinfo=timezone.utc),
            ):
                await hub._handle_tls_client(reader, _FakeWriter())

            # Before the first plantStatus: connected, but no readings offered.
            # After it: available with the fresh reading.
            self.assertEqual(seen, [(True, False, False), (True, True, True)])
            self.assertFalse(low_water.is_on)


class ClockAutoSyncTests(unittest.IsolatedAsyncioTestCase):
    async def test_connect_and_brief_outage_reconnect_sync_immediately(self):
        """Even if a pre-outage socket has not timed out yet, a fresh WS session syncs."""
        fixed_now = datetime(2026, 12, 7, 11, 37, 46, tzinfo=timezone.utc)
        mac = "AABBCCDDEEFF"

        with tempfile.TemporaryDirectory() as config_dir:
            hass = HomeAssistant(config_dir)
            hub = OpenGardenHub(
                hass, tls_port=0, http_mode="disabled", http_port=0,
                version_code=1, revert_stock_ca=False,
            )
            hub._ssl_ctx = MagicMock()

            # Simulate an unclosed pre-outage socket still marked connected
            stale_writer = _FakeWriter()
            hub.devices[mac] = OpenGardenDevice(
                mac=mac, connected=True, writer=stale_writer,
                state={"clock": encode_clock(11, 37, 28)},
            )

            reader = asyncio.StreamReader()
            reader.feed_data(
                b"GET / HTTP/1.1\r\n"
                b"Host: app5.aerogarden.com:8443\r\n"
                b"Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n"
            )
            reader.feed_data(_client_frame({"command": 1, "airGuid": mac, "pullData": {}}))
            # First plantStatus after power loss reports 00:00:10
            reader.feed_data(
                _client_frame(
                    {
                        "command": 3,
                        "airGuid": mac,
                        "pullData": {"plantStatus": {"clock": "00000a", "chooseGarden": 0}},
                    }
                )
            )
            # Second plantStatus confirms the synced clock (no duplicate sync)
            reader.feed_data(
                _client_frame(
                    {
                        "command": 3,
                        "airGuid": mac,
                        "pullData": {
                            "plantStatus": {
                                "clock": encode_clock(11, 37, 46),
                                "chooseGarden": 0,
                            }
                        },
                    }
                )
            )
            reader.feed_eof()

            writer = _FakeWriter()
            with patch("custom_components.opengarden.hub.dt_util.now", return_value=fixed_now):
                await hub._handle_tls_client(reader, writer)

            self.assertTrue(stale_writer.closed)
            msgs = await _decode_sent_messages(bytes(writer.buffer))
            clock_cmds = [
                m["result"]["plantConfig"]["clock"]
                for m in msgs
                if m.get("command") == 2 and "plantConfig" in (m.get("result") or {})
            ]
            self.assertEqual(clock_cmds, [encode_clock(11, 37, 46)])
            self.assertEqual(hub.devices[mac].clock_sync_attempts, 0)

    async def test_drift_retry_backoff_and_recovery(self):
        """Retries up to 3 times spaced 15s apart if MCU drops frame, then backs off 600s."""
        fixed_now = datetime(2026, 12, 7, 14, 0, 0, tzinfo=timezone.utc)
        mac = "AABBCCDDEEFF"

        with tempfile.TemporaryDirectory() as config_dir:
            hass = HomeAssistant(config_dir)
            hub = OpenGardenHub(
                hass, tls_port=0, http_mode="disabled", http_port=0,
                version_code=1, revert_stock_ca=False,
            )
            writer = _FakeWriter()
            dev = OpenGardenDevice(
                mac=mac, connected=True, writer=writer,
                state={"clock": "00000a", "chooseGarden": 0},
            )
            hub.devices[mac] = dev
            hub.async_send_control = AsyncMock()

            now_mono = [100.0]
            with (
                patch("custom_components.opengarden.hub.dt_util.now", return_value=fixed_now),
                patch("custom_components.opengarden.hub.time.monotonic", side_effect=lambda: now_mono[0]),
            ):
                # Attempt 1: connect sync
                await hub._async_maybe_auto_sync_clock(dev, writer, force=True)
                self.assertEqual(hub.async_send_control.await_count, 1)

                # 5s later, still drifted -> within 15s cooldown, skipped
                now_mono[0] = 105.0
                await hub._async_maybe_auto_sync_clock(dev, writer, force=False)
                self.assertEqual(hub.async_send_control.await_count, 1)

                # 15s later -> attempt 2
                now_mono[0] = 115.0
                await hub._async_maybe_auto_sync_clock(dev, writer, force=False)
                self.assertEqual(hub.async_send_control.await_count, 2)

                # 15s later -> attempt 3
                now_mono[0] = 130.0
                await hub._async_maybe_auto_sync_clock(dev, writer, force=False)
                self.assertEqual(hub.async_send_control.await_count, 3)

                # 15s later -> capped at 3 fast attempts, now in 600s backoff
                now_mono[0] = 145.0
                await hub._async_maybe_auto_sync_clock(dev, writer, force=False)
                self.assertEqual(hub.async_send_control.await_count, 3)

                # 600s later -> backoff expired, retries again
                now_mono[0] = 730.0
                await hub._async_maybe_auto_sync_clock(dev, writer, force=False)
                self.assertEqual(hub.async_send_control.await_count, 4)

                # Garden finally updates clock -> attempts reset to 0
                dev.state["clock"] = encode_clock(14, 0, 1)
                now_mono[0] = 735.0
                await hub._async_maybe_auto_sync_clock(dev, writer, force=False)
                self.assertEqual(dev.clock_sync_attempts, 0)

                # Mid-session DST jump (+1 hour) -> immediately syncs again
                dev.state["clock"] = encode_clock(13, 0, 1)
                now_mono[0] = 750.0
                await hub._async_maybe_auto_sync_clock(dev, writer, force=False)
                self.assertEqual(hub.async_send_control.await_count, 5)

    async def test_daily_schedule_registration_execution_and_cleanup(self):
        """Daily 03:05 timer syncs connected devices, isolates errors, and unsubscribes on stop."""
        fixed_now = datetime(2026, 12, 8, 3, 5, 0, tzinfo=timezone.utc)
        unsub = MagicMock()

        with tempfile.TemporaryDirectory() as config_dir:
            hass = HomeAssistant(config_dir)
            hub = OpenGardenHub(
                hass, tls_port=0, http_mode="disabled", http_port=0,
                version_code=1, revert_stock_ca=False,
            )

            with patch(
                "custom_components.opengarden.hub.async_track_time_change",
                return_value=unsub,
            ) as mock_track:
                await hub.async_start()
                mock_track.assert_called_once()
                _, kwargs = mock_track.call_args
                self.assertEqual(kwargs, {"hour": 3, "minute": 5, "second": 0})

            w1 = _FakeWriter()
            w2 = _FakeWriter()
            hub.devices["AA"] = OpenGardenDevice(mac="AA", connected=True, writer=w1, state={"clock": "030455"})
            hub.devices["BB"] = OpenGardenDevice(mac="BB", connected=False, writer=None, state={"clock": "000000"})
            hub.devices["CC"] = OpenGardenDevice(mac="CC", connected=True, writer=w2, state={"clock": "030450"})

            synced: list[str] = []

            async def _fake_send(mac: str, payload: dict) -> None:
                if mac == "AA":
                    raise OSError("transient disconnect")
                synced.append(f"{mac}:{payload['clock']}")

            hub.async_send_control = _fake_send  # type: ignore[method-assign]
            with patch("custom_components.opengarden.hub.dt_util.now", return_value=fixed_now):
                await hub._async_daily_clock_sync(fixed_now)

            # AA failed gracefully, BB was offline, CC synced
            self.assertEqual(synced, [f"CC:{encode_clock(3, 5, 0)}"])

            await hub.async_stop()
            unsub.assert_called_once()
            self.assertIsNone(hub._unsub_daily_sync)


if __name__ == "__main__":
    unittest.main()
