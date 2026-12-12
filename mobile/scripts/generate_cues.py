import math, struct, wave
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'assets'/'audio'
for name,tones in {'start':[(440,.07)],'turn':[(660,.07)],'correct':[(523,.09),(659,.09)],'retry':[(440,.09),(392,.09)],'change':[(494,.07),(554,.07)]}.items():
    values=[]
    for hz,duration in tones:
        count=int(22050*duration)
        values.extend(int(3200*math.sin(2*math.pi*hz*i/22050)*math.sin(math.pi*i/count)**2) for i in range(count))
        values.extend([0]*220)
    with wave.open(str(root/f'{name}.wav'),'wb') as out:
        out.setnchannels(1);out.setsampwidth(2);out.setframerate(22050);out.writeframes(struct.pack('<'+'h'*len(values),*values))