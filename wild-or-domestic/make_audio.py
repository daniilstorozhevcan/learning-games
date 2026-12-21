import sys, json, subprocess, soundfile as sf
from kokoro_onnx import Kokoro
k = Kokoro('/home/claude/kokoro/kokoro-v1.0.onnx', '/home/claude/kokoro/voices-v1.0.bin')
items = json.load(open(sys.argv[1])); out = sys.argv[2]
for it in items:
    samples, sr = k.create(it['text'], voice='af_bella', speed=it.get('speed', .9), lang='en-us')
    wav = f'/tmp/{it["id"]}.wav'; sf.write(wav, samples, sr)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse', '-b:a', '64k', '-ac', '1', f'{out}/{it["id"]}.mp3'])
    print(it['id'], end=' ', flush=True)
