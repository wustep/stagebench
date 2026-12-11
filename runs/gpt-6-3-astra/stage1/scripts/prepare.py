"""Rebuild the bundled grand and its file-by-file provenance from the supplied pack."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import array, subprocess, json

pack = Path('../inputs/samples')
output = Path('public/grand')
output.mkdir(parents=True, exist_ok=True)
source = json.loads((pack/'sample-sources.json').read_text())['sampleSources'][0]

def prepare(pair):
    midi, layer = pair
    root = ['C','D#','F#','A'][midi%12//3]+str(midi//12-1)
    raw = f'grand/salamander-grand-v3/Samples/{root}v{layer}.flac'
    audio = array.array('f', subprocess.check_output(['sox',str(pack/raw),'-t','f32','-','remix','-','trim','0','1']))
    peak = max(map(abs,audio))
    first = next(i for i,x in enumerate(audio) if abs(x) > peak*.035)
    start = max(0,first//48-4)/1000
    path = output/f'{midi}-{layer}.ogg'
    length = 9 if midi<72 else 6
    subprocess.run(['sox',str(pack/raw),'-C','5',str(path),'trim',str(start),str(length),'fade','t','.002','0','1.6'],check=True)
    return dict(path=str(path),origin='pack',packFile=raw,rootNote=root,midi=midi,velocityLayer=layer,
                processing=f'Trim {start} s from onset, up to {length} s, 2 ms fade in, 1.6 s fade out, stereo Ogg Vorbis q5')

with ThreadPoolExecutor(4) as pool:
    files = list(pool.map(prepare,[(m,v) for m in range(21,109,3) for v in (7,13)]))

details = json.loads(Path('IMPLEMENTATION_DETAILS.json').read_text())
details['audio'] = dict(strategy='One recorded Yamaha C5 grand. Nearest minor-third root with playback-rate transposition, two attack dynamics and continuous gain. Live additive fallback during loading or on sample failure.',
    generatedSources=['In-memory decaying harmonic piano buffers in src/audio.ts, no bundled generated files'],
    sampleSources=[source],files=files,
    notes=['A4 and higher have a small playback-rate correction for measured treble stretch. Velocity 1–87 uses v7, 88–127 uses v13. No external downloads. Panel controls are presentation only.'])
details['unsupported']=['All panel functions including Master Level, Organ, Synth, Programs, Morph, Layer Effects and piano settings',
 'Aftertouch, pedal noise, half-pedaling, soft and sostenuto pedals, triple pedal configuration',
 'Piano size classes, INFO view, Sound Manager and preset library']
Path('IMPLEMENTATION_DETAILS.json').write_text(json.dumps(details,indent=2,ensure_ascii=False)+'\n')
