# Second listening pass: the Audio Spectrogram Transformer (AST, fine-tuned on
# AudioSet) tags each 10-second window of the exact preview the game plays,
# for the instrument and vocal classes behind the listening answers.
import json, sys, subprocess, time, urllib.request
import numpy as np, torch
from transformers import ASTFeatureExtractor, ASTForAudioClassification

shard, shards = int(sys.argv[1]), int(sys.argv[2])
songs = json.load(open('tools/bonus/songs-min.json'))
mine = [s for i, s in enumerate(songs) if i % shards == shard and s.get('itunesId')]
WANT = ['Saxophone', 'Whistling', 'Whistle', 'Harmonica', 'Accordion', 'Bagpipes', 'Banjo', 'Ukulele', 'Sitar', 'Steelpan',
        'Marimba, xylophone', 'Flute', 'Trumpet', 'Brass instrument', 'Trombone', 'French horn', 'Violin, fiddle', 'Bowed string instrument',
        'String section', 'Cello', 'Harp', 'Choir', 'Theremin', 'Yodeling', 'Beatboxing', 'Scratching (performance technique)', 'Mandolin',
        'Glockenspiel', 'Jingle bell', 'Cowbell', 'Didgeridoo', 'Church bell', 'Bell', 'Synthetic singing', 'Clarinet', 'Piano', 'Organ',
        'Hammond organ', 'Electric guitar', 'Acoustic guitar', 'Steel guitar, slide guitar', 'Orchestra', 'Tabla', 'Tubular bells', 'Vibraphone',
        'Harpsichord', 'Clapping', 'Finger snapping', 'Gospel music', 'A capella', 'Children shouting', 'Child singing']

def get_json(url):
    for i in range(6):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'UpBeatBonusCollector/1.0'}), timeout=30))
        except Exception as e:
            print('retry', e); time.sleep(3 * (i + 1))
    raise RuntimeError(url)

previews = {}
for k in range(0, len(mine), 100):
    j = get_json('https://itunes.apple.com/lookup?id=' + ','.join(str(s['itunesId']) for s in mine[k:k + 100]) + '&entity=song&country=US')
    for r in j.get('results', []):
        if r.get('previewUrl'): previews[r['trackId']] = r['previewUrl']
    time.sleep(2)

fe = ASTFeatureExtractor.from_pretrained('MIT/ast-finetuned-audioset-10-10-0.4593')
model = ASTForAudioClassification.from_pretrained('MIT/ast-finetuned-audioset-10-10-0.4593').eval()
torch.set_num_threads(4)
idx = {model.config.id2label[i]: i for i in range(len(model.config.id2label))}
cols = [idx[w] for w in WANT if w in idx]
names = [w for w in WANT if w in idx]
out = {'classes': names}
for n, s in enumerate(mine):
    url = previews.get(s['itunesId'])
    if not url: continue
    path = 'clip.m4a'
    try: urllib.request.urlretrieve(url, path)
    except Exception as e: print('fail', s['id'], e); continue
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True).stdout
    a = np.frombuffer(raw, dtype=np.float32).copy()
    secs = len(a) / 16000
    wins = []
    for start in range(0, max(1, int(secs) - 4), 3):   # 5-second windows, every 3 seconds
        seg = a[start * 16000:(start + 5) * 16000]
        with torch.no_grad():
            logits = model(**fe(seg, sampling_rate=16000, return_tensors='pt')).logits[0]
        p = torch.sigmoid(logits).numpy()
        wins.append([int(round(float(p[c]) * 100)) for c in cols])
    out[s['id']] = wins
    print(n + 1, '/', len(mine), s['id'], flush=True)
import os
os.makedirs('out', exist_ok=True)
json.dump(out, open(f'out/ast-{shard:02d}.json', 'w'))
