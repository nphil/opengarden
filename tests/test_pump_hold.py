"""Manual pump hold: on keeps re-sending test runs until off, low water or disconnect."""
import asyncio
import tempfile
import unittest
from unittest.mock import patch

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from custom_components.opengarden import hub as hub_mod
from custom_components.opengarden.hub import OpenGardenDevice, OpenGardenHub

MAC = "A4:0D:BC:07:8F:CC"


class PumpHold(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._dir = tempfile.TemporaryDirectory()
        self.hass = HomeAssistant(self._dir.name)
        self.hub = OpenGardenHub(
            self.hass, tls_port=0, http_mode="auto", http_port=0,
            version_code=1, revert_stock_ca=False,
        )
        self.dev = OpenGardenDevice(mac=MAC, connected=True, state={"pumpLevel": 1, "pumpStat": 0})
        self.hub.devices[MAC] = self.dev
        self.sent: list[dict] = []

        async def send(mac, payload):
            if not self.dev.connected:
                raise RuntimeError("not connected")
            self.sent.append(payload)

        self.hub.async_send_control = send
        self._patch = patch.object(hub_mod, "_PUMP_KEEPALIVE_S", 0.01)
        self._patch.start()

    async def asyncTearDown(self):
        self._patch.stop()
        await self.hub.async_stop()
        self._dir.cleanup()

    async def test_on_holds_until_off_and_schedule_is_untouched(self):
        await self.hub.async_set_pump(MAC, True)
        self.assertTrue(self.dev.pump_on)
        await asyncio.sleep(0.06)
        self.assertGreaterEqual(len(self.sent), 3)
        self.assertTrue(all(p == {"pumpTest": 1} for p in self.sent))

        await self.hub.async_set_pump(MAC, False)
        self.assertFalse(self.dev.pump_on)
        count = len(self.sent)
        await asyncio.sleep(0.05)
        self.assertEqual(len(self.sent), count)
        self.assertIsNone(self.dev.pump_task)

        # Turning on again works after off (the reported bug: stuck switch).
        await self.hub.async_set_pump(MAC, True)
        self.assertTrue(self.dev.pump_on)

    async def test_finishing_run_reported_after_off_while_running(self):
        await self.hub.async_set_pump(MAC, True)
        self.dev.state["pumpStat"] = 1
        await self.hub.async_set_pump(MAC, False)
        self.assertTrue(self.dev.pump_finishing)
        self.dev.pump_test_sent -= hub_mod.PUMP_TEST_RUN_S
        self.assertFalse(self.dev.pump_finishing)

    async def test_low_water_refuses_on_and_releases_hold(self):
        self.dev.state["pumpLevel"] = 0
        with self.assertRaises(HomeAssistantError):
            await self.hub.async_set_pump(MAC, True)
        self.assertEqual(self.sent, [])

        self.dev.state["pumpLevel"] = 1
        await self.hub.async_set_pump(MAC, True)
        self.dev.state["pumpLevel"] = 0
        await asyncio.sleep(0.05)
        self.assertFalse(self.dev.pump_on)
        self.assertIsNone(self.dev.pump_task)

    async def test_disconnect_releases_hold(self):
        await self.hub.async_set_pump(MAC, True)
        self.dev.connected = False
        await asyncio.sleep(0.05)
        self.assertFalse(self.dev.pump_on)


if __name__ == "__main__":
    unittest.main()
