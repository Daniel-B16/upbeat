set -x
U=$(curl -s 'https://itunes.apple.com/lookup?id=1499378607&entity=song&country=US' | python3 -c "import json,sys;print(json.load(sys.stdin)['results'][0]['previewUrl'])")
echo "$U"
curl -sI -H 'Origin: https://playupbeat.io' "$U" | head -30
curl -s -o /dev/null -D - -H 'Origin: https://playupbeat.io' -H 'Range: bytes=0-100' "$U" | head -30
