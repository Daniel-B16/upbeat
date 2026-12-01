# Runs on a GitHub Actions runner. For one shard of the songs: fetch the exact
# 30-second iTunes preview the game plays (US store), then
#  - PANNs sound-event detection (AudioSet classes), per second
#  - Whisper language ID + transcript on overlapping 10-second windows
import json, sys, subprocess, time, urllib.request, os
import numpy as np

shard, shards = int(sys.argv[1]), int(sys.argv[2])
songs = json.load(open('tools/bonus/songs-min.json'))
mine = [s for i, s in enumerate(songs) if i % shards == shard and s.get('itunesId')]

def get_json(url):
    for i in range(6):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'UpBeatBonusCollector/1.0'})
            return json.load(urllib.request.urlopen(req, timeout=30))
        except Exception as e:
            print('retry', url, e); time.sleep(3 * (i + 1))
    raise RuntimeError(url)

previews = {}
for k in range(0, len(mine), 100):
    ids = ','.join(str(s['itunesId']) for s in mine[k:k + 100])
    j = get_json(f'https://itunes.apple.com/lookup?id={ids}&entity=song&country=US')
    for r in j.get('results', []):
        if r.get('previewUrl'): previews[r['trackId']] = r['previewUrl']
    time.sleep(2)

def decode(path, rate):
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-ac', '1', '-ar', str(rate), '-f', 'f32le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()

from panns_inference import SoundEventDetection, labels
sed = SoundEventDetection(checkpoint_path=None, device='cpu')
from faster_whisper import WhisperModel
whisper = WhisperModel('medium', device='cpu', compute_type='int8', cpu_threads=4)

out = {}
os.makedirs('clips', exist_ok=True)
for n, s in enumerate(mine):
    url = previews.get(s['itunesId'])
    if not url:
        out[s['id']] = {'error': 'no preview'}; continue
    path = f"clips/{s['id']}.m4a"
    try:
        urllib.request.urlretrieve(url, path)
    except Exception as e:
        out[s['id']] = {'error': str(e)}; continue
    rec = {'url': url}
    a32 = decode(path, 32000)
    rec['seconds'] = round(len(a32) / 32000, 2)
    fw = sed.inference(a32[None, :])[0]  # (T, 527)
    per_sec = int(round(fw.shape[0] / max(1e-6, len(a32) / 32000)))
    secs = int(np.ceil(fw.shape[0] / per_sec))
    sec_max = np.stack([fw[i * per_sec:(i + 1) * per_sec].max(axis=0) for i in range(secs)])  # (secs, 527)
    rec['sed'] = {labels[c]: [int(round(v * 100)) for v in sec_max[:, c]] for c in range(len(labels)) if sec_max[:, c].max() >= 0.05}
    a16 = decode(path, 16000)
    def tr(audio):
        segs, info = whisper.transcribe(audio, beam_size=5, condition_on_previous_text=False, vad_filter=False)
        segs = list(segs)
        return {'lang': info.language, 'p': round(info.language_probability, 3),
                'top': [(l, round(p, 3)) for l, p in (info.all_language_probs or [])[:4]],
                'text': ' '.join(x.text.strip() for x in segs),
                'logprob': round(float(np.mean([x.avg_logprob for x in segs])), 3) if segs else None,
                'nospeech': round(float(np.mean([x.no_speech_prob for x in segs])), 3) if segs else None}
    rec['whole'] = tr(a16)
    wins = []
    for start in range(0, max(1, int(len(a16) / 16000) - 9), 5):
        w = tr(a16[start * 16000:(start + 10) * 16000]); w['start'] = start; wins.append(w)
    rec['windows'] = wins
    out[s['id']] = rec
    print(n + 1, '/', len(mine), s['id'], rec['whole']['lang'], flush=True)
    os.remove(path)

os.makedirs('out', exist_ok=True)
json.dump(out, open(f'out/audio-{shard:02d}.json', 'w'))
