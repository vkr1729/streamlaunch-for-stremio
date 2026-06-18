import unittest
import base64
import zlib
import urllib.parse
import json

import sys
import os

# Add parent dir to path to import handler
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

try:
    from stremio_player_handler import decode_stremio_payload
except ImportError:
    # Handle the hyphenated module name
    import importlib.machinery
    import importlib.util
    loader = importlib.machinery.SourceFileLoader("stremio_player_handler", os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "stremio-player-handler"))
    stremio_player_handler = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    loader.exec_module(stremio_player_handler)
    decode_stremio_payload = stremio_player_handler.decode_stremio_payload

class TestStremioHandler(unittest.TestCase):
    def test_decode_payload_success(self):
        # Create a valid payload
        data = {"url": "http://example.com/video.mp4"}
        json_str = json.dumps(data)
        compressed = zlib.compress(json_str.encode('utf-8'))
        b64 = base64.urlsafe_b64encode(compressed).decode('utf-8').rstrip('=')
        payload = urllib.parse.quote(b64)
        
        result = decode_stremio_payload(payload)
        self.assertEqual(result.get("url"), "http://example.com/video.mp4")
        
    def test_decode_payload_double_encoded(self):
        # Create a payload with %3D to simulate what happens when content.js encodeURIComponent's an already encoded payload
        data = {"url": "http://example.com/video.mp4"}
        json_str = json.dumps(data)
        compressed = zlib.compress(json_str.encode('utf-8'))
        b64 = base64.urlsafe_b64encode(compressed).decode('utf-8')
        # Simulate base64 with ==
        if not b64.endswith('='):
            b64 += '=='
        # 1st encode (hash)
        encoded1 = urllib.parse.quote(b64, safe='')
        # 2nd encode (content.js)
        encoded2 = urllib.parse.quote(encoded1, safe='')
        
        result = decode_stremio_payload(encoded2)
        self.assertEqual(result.get("url"), "http://example.com/video.mp4")
        
    def test_decode_payload_zip_bomb(self):
        # Create a highly compressible payload
        data = {"url": "A" * (20 * 1024 * 1024)} # 20MB of 'A's
        json_str = json.dumps(data)
        compressed = zlib.compress(json_str.encode('utf-8'))
        b64 = base64.urlsafe_b64encode(compressed).decode('utf-8').rstrip('=')
        payload = urllib.parse.quote(b64)
        
        # Max is 10MB so this should raise ValueError
        with self.assertRaises(ValueError) as context:
            decode_stremio_payload(payload)
        self.assertIn("exceeds maximum allowed size", str(context.exception))
        
    def test_decode_invalid_base64(self):
        with self.assertRaises(Exception):
            decode_stremio_payload("not-base-64!")

if __name__ == '__main__':
    unittest.main()
