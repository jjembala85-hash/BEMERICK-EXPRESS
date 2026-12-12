# Saves a value as an encrypted GitHub Actions secret (needs PyNaCl).
# Run: python tools/server/set-github-secret.py <github token> <SECRET_NAME> <file holding the value>
import sys, json, base64, urllib.request
from nacl import encoding, public
tok, name, valfile = sys.argv[1], sys.argv[2], sys.argv[3]
repo = "jjembala85-hash/BEMERICK-EXPRESS"
H = {"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json", "User-Agent": "bx-setup"}
key = json.load(urllib.request.urlopen(urllib.request.Request(f"https://api.github.com/repos/{repo}/actions/secrets/public-key", headers=H)))
value = open(valfile, encoding="utf-8").read().strip()
sealed = public.SealedBox(public.PublicKey(key["key"].encode(), encoding.Base64Encoder())).encrypt(value.encode())
body = json.dumps({"encrypted_value": base64.b64encode(sealed).decode(), "key_id": key["key_id"]}).encode()
r = urllib.request.urlopen(urllib.request.Request(f"https://api.github.com/repos/{repo}/actions/secrets/{name}", data=body, method="PUT", headers={**H, "Content-Type": "application/json"}))
print(name, "updated, HTTP", r.status)
