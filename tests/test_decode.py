import urllib.parse
import base64
import zlib
import json

def test(hash_payload):
    # What content.js does currently:
    payload_match1 = hash_payload
    # content.js: encodeURIComponent(payload)
    js_encoded = urllib.parse.quote(payload_match1, safe='')
    print("JS encoded:", js_encoded)
    
    # What python handler does currently:
    decoded = urllib.parse.unquote(js_encoded)
    while '%' in decoded:
        new_decoded = urllib.parse.unquote(decoded)
        if new_decoded == decoded:
            break
        decoded = new_decoded
    print("Python unquoted 1:", decoded)
    
    # padding
    decoded += '=' * (-len(decoded) % 4)
    print("Padded:", decoded)
    
    try:
        raw = base64.urlsafe_b64decode(decoded)
        print("Success!")
    except Exception as e:
        print("Error:", e)

# Let's say Stremio payload has %3D in it
test('eyJmb28iOiJiYXIifQ%3D%3D')
