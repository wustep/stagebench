"""Rebuild the bundled library and its file-by-file provenance from the supplied pack."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import array, subprocess, json, shutil, struct, sys

pack = Path('../inputs/samples')
output = Path('public/grand')
output.mkdir(parents=True, exist_ok=True)
sources = json.loads((pack/'sample-sources.json').read_text())["sampleSources"]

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

def extra(raw):
    rel = str(raw.relative_to(pack))
    family = rel.split('/')[0]
    electric = family == 'electric'
    if electric:
        _, number, _, root, _ = raw.stem.split('_')
        midi = int(number)
        dynamic="single"
    else:
        root, dynamic = raw.stem.split('v')
        midi = 12*(1+int(root[-1]))+['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'].index(root[:-1])
    audio = array.array('f', subprocess.check_output(['sox',str(raw),'-t','f32','-','remix','-','trim','0','1']))
    peak = max(map(abs,audio))
    first = next(i for i,x in enumerate(audio) if abs(x) > peak*.045)
    start = round(max(0,first/44100-.004),5)
    path = Path('public')/family/(f'{midi}-{dynamic}'+('.wav' if electric else '.ogg'))
    path.parent.mkdir(parents=True, exist_ok=True)
    entry = dict(path=str(path), origin='pack', packFile=rel, rootNote=root, midi=midi, velocityLayer=dynamic)
    if electric:
        shutil.copyfile(raw,path)
        data=raw.read_bytes()
        a,b=struct.unpack_from('<II',data,data.index(b'smpl')+52)
        entry.update(offset=start, loopStart=a/44100, loopEnd=(b+1)/44100,
          processing='Original mono PCM WAV. Use measured onset offset and recorded smpl loop at playback with a decaying envelope.')
    else:
        length = min(8 if midi<70 else 5, round(float(subprocess.check_output(['soxi','-D',str(raw)]))-start-.001,5))
        fade=min(1,round(length*.2,4))
        subprocess.run(['sox',str(raw),'-C','5',str(path),'trim',str(start),str(length),'gain','-2','fade','t','.002','0',str(fade)],check=True)
        entry.update(processing=f'Trim {start} s of lead, {length} s, -2 dB, 2 ms fade in, {fade} s fade out, stereo Ogg Vorbis q5')
    return entry

details = json.loads(Path('IMPLEMENTATION_DETAILS.json').read_text())
with ThreadPoolExecutor(4) as pool:
    if '--keep-grand' in sys.argv:
        files = [f for f in details['audio']['files'] if f['path'].startswith('public/grand/')]
    else:
        files = list(pool.map(prepare,[(m,v) for m in range(21,109,3) for v in (7,13)]))
    files.extend(pool.map(extra, sorted((pack/'upright').rglob('*.flac'))+sorted((pack/'electric/learman-rhodes-gm').rglob('*.wav'))))

details['phase']=2
details['audio'] = dict(strategy='Stereo Salamander C5 and Kawai KW recordings at two dynamics, mono Mark I recordings with velocity filtering. Nearest root by dynamic, playback-rate transposition, attack energy matching and continuous velocity gain.',
    generatedSources=['Live additive Clav, Digital, Misc and fallback piano buffers', 'Mathematical modulation signals and seeded stereo impulse responses generated in memory'],
    sampleSources=[sources[i] for i in [0,1,3]],files=files,
    notes=['Grand uses v7 below 88 and v13 above, with treble stretch correction. Upright uses L through 80, then H. Electric uses one dynamic per root. Thresholds follow KB Touch.',
    'String resonance is simulated. Twin, JC and Small approximate amplifier/speaker responses with nonlinear drive and different voicings. Rotary shares horn and bass motion across isolated layer paths.'])
details['unsupported']=['Organ, Synth and Program functions including presets, splits, scenes, morphs and program master clock. Effects use a local tap clock.',
 'Aftertouch, pedal noise, half-pedaling, soft and sostenuto pedals, triple pedal configuration',
 'Piano size classes, INFO view, Sound Manager and preset library',
 'FX variations, Chorale, delay loop effects, Analog, Ping Pong, Wah/Pump pedal, rotary close mic and stop angle, post-rotary global reverb']
Path('IMPLEMENTATION_DETAILS.json').write_text(json.dumps(details,indent=2,ensure_ascii=False)+'\n')
