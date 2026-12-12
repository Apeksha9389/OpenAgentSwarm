"""Numerical (SciPy SLSQP) optimum of the constant-profile relaxation for the 34 partitions.
Columns: partition, difference budgets only, difference+sum budgets, sum budgets only.
Descriptive only; not used in any proof."""
import csv, numpy as np
from math import prod
from scipy.optimize import minimize
d=np.array([55,62,30,53,62,64,28,46])/100
rows=list(csv.DictReader(open(__import__('pathlib').Path(__file__).resolve().parent.parent/'upper-fibre-dichotomy'/'block-profiles.csv')))
def mats(p):
    n=len(p)
    A=[np.array([[0.5*((s in {a-b for a in P for b in Q})+(-s in {a-b for a in P for b in Q})) for Q in p] for P in p]) for s in range(8)]
    S=[np.array([[0.5*(sg in {a+b for a in P for b in Q}) for Q in p] for P in p]) for sg in range(15)]
    return A,S
def opt(w,cons,n,tries=200,rng=np.random.default_rng(1)):
    best=0;bx=None
    C=[{'type':'ineq','fun':(lambda x,M=M:1-x@M@x)} for M in cons]
    for _ in range(tries):
        x0=rng.random(n); x0/=np.sqrt(max(x0@M@x0 for M in cons))
        r=minimize(lambda x:-w@x,x0,constraints=C,bounds=[(0,None)]*n,method='SLSQP')
        if r.success and all(r.x@M@r.x<=1+1e-7 for M in cons) and -r.fun>best: best=-r.fun;bx=r.x
    return best,bx
for row in rows:
    p=tuple(tuple(map(int,x)) for x in row['partition'].split('|'))
    w=np.array([1-prod(d[b] for b in P) for P in p])
    A,S=mats(p)
    a,_=opt(w,A,len(p),60)
    b,bx=opt(w,A+S,len(p),60)
    c,_=opt(w,S,len(p),30)
    print(row['partition'], round(a,4), round(b,4), round(c,4), 'EXCLUDED' if b<1.5 else '')
