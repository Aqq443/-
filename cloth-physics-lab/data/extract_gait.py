"""gait-motion-lab (MIT, na-bey) が生成した F01 の歩行・走行から、体の形に要る 33 点だけを取り出し、
12 次までの周期フーリエ係数（0.01 mm 単位の整数）にする。"""
import json,sys,numpy as np
src,out=sys.argv[1:3]; d=json.load(open(src))
names=['hips','sacrum','asis.L','asis.R','L5','L3','L1','lower_chest','mid_chest','chest','neck','head','head_end']
for s in '.L','.R': names+=[a+s for a in('thigh','shin','foot','heel','toe')]+['toe'+s+'_end']+[a+s for a in('upper_arm','forearm','hand')]+['hand'+s+'_end']
H=12; res={'names':names,'harmonics':H,'unit':'0.01 mm','clips':{}}
for c in d['clips']:
  if c['id'] not in('F01_walk','F01_run'): continue
  P=np.array([[f['p'][n] for n in names] for f in c['frames']]); n=len(P); F=np.fft.rfft(P,axis=0)/n; F[1:]*=2
  k=np.arange(n)[:,None]*np.arange(H+1)[None]*2*np.pi/n
  Q=np.einsum('fk,kpa->fpa',np.cos(k),F.real[:H+1])-np.einsum('fk,kpa->fpa',np.sin(k),F.imag[:H+1])
  err=np.linalg.norm(Q-P,axis=2); print(c['id'],'max',err.max().round(2),'mm rms',np.sqrt((err**2).mean()).round(2))
  co=np.concatenate([F.real[:H+1],-F.imag[1:H+1]]) # cos0..H, sin1..H
  res['clips'][c['mode']]={'frames':n,'speed':round(c['speed_m_s'],4),'height_cm':c['height_cm'],'fit_max_mm':round(float(err.max()),2),'fit_rms_mm':round(float(np.sqrt((err**2).mean())),2),
     'coef':np.rint(co.transpose(1,2,0)*100).astype(int).ravel().tolist()}
open(out,'w').write(json.dumps(res,separators=(',',':')))
