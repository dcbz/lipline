"""Pack the exact VOF geometry, both support branches and recorded flow
into one mobile-friendly lossless gzip payload."""
from pathlib import Path
import gzip,struct,json,sys
b=Path(sys.argv[1]);v=Path(sys.argv[2]);out=Path(sys.argv[3]);out.parent.mkdir(parents=True,exist_ok=True)
manifest=json.loads((b/'manifest.json').read_text())
# Optional time-decimation outside the dynamic crest: retain actual CFD
# frames, never morph or invent intermediary wave geometry.
if '--adaptive32' in sys.argv:
 manifest['frames']=[f for f in manifest['frames'] if .85<=f['time']<=2.15 or f['frame']%2==0]
aeration=all((b/f"aeration-{f['frame']:03d}.bin").exists() and (b/f"droplets-{f['frame']:03d}.bin").exists() for f in manifest['frames'])
meta=json.dumps(manifest,separators=(',',':')).encode()
payload=bytearray((b'CFD2' if aeration else b'CFD1')+struct.pack('<I',len(meta))+meta)
for fr in manifest['frames']:
 f=fr['frame']
 paths=[b/f'mesh-{f:03d}.bin',b/f'contact-{f:03d}.bin',b/f'aperture-{f:03d}.bin',v/f'velocity-{f:03d}.bin',b/f'top-{f:03d}.bin']
 if aeration:paths += [b/f'aeration-{f:03d}.bin',b/f'droplets-{f:03d}.bin']
 for path in paths:
  d=path.read_bytes();payload+=struct.pack('<I',len(d))+d
with gzip.open(out,'wb',compresslevel=6) as f:f.write(payload)
print('frames',len(manifest['frames']),'raw bytes',len(payload),'gzip bytes',out.stat().st_size)
