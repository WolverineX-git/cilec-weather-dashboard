import gzip
import io
import tempfile
import unittest
import urllib.error
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
from collector.http import fetch_json
from collector.storage import read_json, write_json

class Response(io.BytesIO):
    def __init__(self, data, headers=None):
        super().__init__(data)
        self.headers = headers or {}

class HttpTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / "cache.json.gz"
        self.now = datetime(2026, 1, 1, 12, tzinfo=timezone.utc)
        self.url = "https://example.test/data"
    def tearDown(self):
        self.temp.cleanup()
    def cache(self, **extras):
        write_json(self.path, {"url": self.url, "fetched_at": "2026-01-01T10:00:00Z",
                               "payload": {"value": 2}, **extras})
    @patch("collector.http.urllib.request.urlopen")
    def test_minimum_provider_cache_avoids_repeated_requests(self, request):
        self.cache()
        data, acquired = fetch_json(self.url, self.path, ttl_seconds=10800, now=self.now)
        self.assertEqual(data, {"value": 2})
        self.assertEqual(acquired, "2026-01-01T10:00:00Z")
        request.assert_not_called()
    @patch("collector.http.urllib.request.urlopen")
    def test_expires_honored_beyond_minimum_ttl(self, request):
        self.cache(expires="Thu, 01 Jan 2026 14:00:00 GMT")
        fetch_json(self.url, self.path, ttl_seconds=3600, now=self.now)
        request.assert_not_called()
    @patch("collector.http.urllib.request.urlopen")
    def test_changed_request_url_invalidates_cached_response(self, request):
        self.cache()
        request.return_value = Response(b'{"value":4}')
        data, _ = fetch_json(self.url + "?point=other", self.path, ttl_seconds=10800, now=self.now)
        self.assertEqual(data["value"], 4)
        self.assertEqual(request.call_count, 1)
    @patch("collector.http.urllib.request.urlopen")
    def test_gzip_decoded_without_losing_provenance(self, request):
        request.return_value = Response(gzip.compress(b'{"value":7}'), {"Content-Encoding": "gzip", "Last-Modified": "Thu, 01 Jan 2026 11:00:00 GMT"})
        data, acquired = fetch_json(self.url, self.path, now=self.now)
        self.assertEqual(data["value"], 7)
        self.assertTrue(read_json(self.path)["last_modified"])
        self.assertEqual(read_json(self.path)["fetched_at"], acquired)
        self.assertEqual(request.call_args[0][0].get_header("Accept-encoding"), "gzip")
    @patch("collector.http.urllib.request.urlopen")
    def test_conditional_304_preserves_original_acquisition(self, request):
        modified = "Thu, 01 Jan 2026 10:00:00 GMT"
        self.cache(last_modified=modified)
        request.side_effect = urllib.error.HTTPError(self.url, 304, "Unmodified", {}, None)
        data, acquired = fetch_json(self.url, self.path, ttl_seconds=3600, now=self.now)
        self.assertEqual(data["value"], 2)
        self.assertEqual(acquired, "2026-01-01T10:00:00Z")
        self.assertEqual(request.call_args[0][0].get_header("If-modified-since"), modified)
        self.assertIn("checked_at", read_json(self.path))
    @patch("collector.http.urllib.request.urlopen")
    def test_rate_limit_has_no_immediate_retry(self, request):
        request.side_effect = urllib.error.HTTPError(self.url, 429, "Rate limited", {"Retry-After": "3600"}, None)
        with self.assertRaises(RuntimeError):
            fetch_json(self.url, self.path, now=self.now)
        self.assertEqual(request.call_count, 1)

if __name__ == "__main__":
    unittest.main()
