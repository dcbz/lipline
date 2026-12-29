"""Add a tested riding profile to the exact, widened physical CFD2 recording.

Geometry, support, top, velocity, foam and droplet blocks are preserved bit for bit.
The guide is an independently ridden trajectory, verified on this exact manifest.
"""
from pathlib import Path
import gzip,json,struct,sys
src=Path(sys.argv[1]); candidate=Path(sys.argv[2]); out=Path(sys.argv[3])
rows=json.loads(candidate.read_text())
c=rows[0] if isinstance(rows,list) else rows
assert c["airs"]>=10 and c["clean"]>=11 and c["cleanPumps"]==6, "Candidate has not passed riding profile gates"
assert c["ref"]["peak"]>=1.8 and c["ref"]["open"]>1, "Independent reference must be a genuine air after a usable barrel"
data=gzip.decompress(src.read_bytes())
assert data[:4]==b"CFD2"
n=struct.unpack_from("<I",data,4)[0]; meta=json.loads(data[8:8+n])
assert len(meta["frames"])==97 and meta["frames"][-1]["time"]==6, "Not the entire physical recording"
assert meta["bounds"]==[-13.5,13.5,-5.6,43.25], "Not the widened domain"
reference=c["reference"]
metadata=dict(spawn=c["spawn"],rampControl=c["control"],rampGuide=c["guide"],
  validationRoute={"mode":"pump" if "pump" in reference else "hold",**reference},
  sourceSimulation={"reefExtraSpan":2.5,"incidentBearing":-6,"incidentAmplitudeScale":1.07,"localRefinement":8,"backgroundRefinement":7,"fineGridFollowsShoulderAfter":3.5,"physicalModel":26,"rawDomainX":[-14,15]})
assert metadata["rampControl"]["wideLanding"] and metadata["rampControl"]["planingRail"]
meta.update(metadata)
h=json.dumps(meta,separators=(",",":")).encode();payload=data[8+n:]
out.parent.mkdir(parents=True,exist_ok=True)
out.write_bytes(gzip.compress(b"CFD2"+struct.pack("<I",len(h))+h+payload,compresslevel=6))
r=gzip.decompress(out.read_bytes());assert r[8+struct.unpack_from("<I",r,4)[0]:]==payload
print(out,len(payload),"unchanged physical bytes",out.stat().st_size,"compressed bytes")
