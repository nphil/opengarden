"""Regression check for an open garden connection while HA finishes startup."""
import asyncio
import tempfile
import unittest
from unittest.mock import MagicMock

from homeassistant.core import HomeAssistant

from custom_components.opengarden.hub import OpenGardenHub


class HubLifecycle(unittest.IsolatedAsyncioTestCase):
    async def test_connected_client_does_not_hold_startup_or_survive_stop(self):
        with tempfile.TemporaryDirectory() as config_dir:
            hass = HomeAssistant(config_dir)
            hub = OpenGardenHub(
                hass, tls_port=0, http_mode="auto", http_port=0,
                version_code=1, revert_stock_ca=False,
            )
            started = asyncio.Event()

            async def client(reader, writer):
                started.set()
                await asyncio.Event().wait()

            hub._handle_tls_client = client
            hub._spawn_tls_client(MagicMock(), MagicMock())
            try:
                await asyncio.wait_for(started.wait(), 1)
                task, = hub._active_tasks
                await asyncio.wait_for(hass.async_block_till_done(), 1)
                self.assertFalse(task.done())
            finally:
                await asyncio.wait_for(hub.async_stop(), 1)
            self.assertTrue(task.cancelled())
            self.assertFalse(hub._active_tasks)


if __name__ == "__main__":
    unittest.main()
