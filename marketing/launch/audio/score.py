"""Original 120 bpm launch cue. Render under the film before adding speech."""
from array import array
from math import exp, pi, sin, tau, ceil
import sys
from random import Random

rate = 48000
samples = round(rate * float(sys.argv[1]))
left, right = (array('f', [0]) * samples for _ in range(2))
rng = Random(204)


def note(at, midi, length, gain, pan=0, kind='bell'):
    hz = 440 * 2**((midi-69)/12)
    start = round(at*rate)
    size = min(samples-start, round(length*rate))
    for i in range(size):
        t = i/rate
        phase = 2*pi*hz*t
        if kind == 'kick':
            v = sin(phase+13*(1-exp(-55*t))) * exp(-13*t)
        elif kind == 'tick':
            v = rng.uniform(-1,1) * exp(-100*t)
        elif kind == 'bass':
            v = (sin(phase)+.2*sin(phase*2))*min(1,65*t)*exp(-4*t)
        else:
            v = sin(phase+.48*sin(2.01*phase)*exp(-9*t))*exp(-4*i/size)*min(1,150*t)
        amp = gain*v*min(1,(size-i)/450)
        left[start+i] += amp*(1-pan)
        right[start+i] += amp*(1+pan)


def compose():
    chords = [(38,62,66,69,76),(33,61,64,69,71),(35,62,66,69,73),(31,59,62,66,69)]
    for bar in range(ceil(samples / rate / 2)):
        beat = 2*bar
        root,*upper = chords[bar%4]
        if beat in [38, 52]:
            continue
        for offset in ([0,1.25] if beat<8 or beat>=32 and beat<40 else [0,.75,1,1.75]):
            note(beat+offset,root,.46,.16,kind='bass')
        for offset in ([0] if beat<8 or beat>=32 and beat<40 else [0,1]):
            note(beat+offset,32,.32,.21,kind='kick')
        if 8<=beat<32 or 40<=beat<50:
            for i in range(8):
                note(beat+i*.25,60,.05,.07 if i%2 else .022,(-1)**i*.36,'tick')
        for i,j in enumerate([0,2,1,3]):
            if 32<=beat<40 and i>0:
                break
            note(beat+[0,.375,.75,1.5][i],upper[j],.82,.064,(-1)**i*.26)
    for at in [.7,2.5,3.6,5,8,10.5,13.5,14.86,16.08,17.3,19,20.5,23.5,27,31,35,38,40,44,46,49,51]:
        note(at,81,.17,.045,.2)
        note(at+.072,88,.23,.032,-.2)
    for at in [40,51]:
        for j,key in enumerate([62,69,76,78]):
            note(at+.125*j,key,2.5,.082,(j-1.5)*.25)
    note(52,38,1.7,.2,kind='bass')
    for i,key in enumerate([62,66,69,76]):
        note(52+i*.068,key,2.7,.075,(i-1.5)*.25)


def paper_sound():
    """Short air movement, low palm contact, then two closely spaced paper taps."""
    rng=Random(49)
    for start in map(float,sys.argv[2:]):
        contact=round(start*rate)
        low=mid=0
        for i in range(-7200,12000):
            t=i/rate
            noise=rng.uniform(-1,1)
            low+=.095*(noise-low)
            mid+=.53*(noise-mid)
            if t<0:
                v=.13*low*sin((t+.15)*tau/.30)**2
            else:
                body=sin(tau*(123*t+.96*(1-exp(-94*t))))*exp(-53*t)
                v=.19*body+.28*(mid-low)*exp(-82*t)
                for delay,amount in [(.003,.15),(.012,.072),(.028,.031)]:
                    if t>delay:
                        v+=amount*(noise-mid)*exp(-180*(t-delay))
                v+=.085*low*exp(-27*t)
            if 0 <= contact+i < samples:
                left[contact+i] += v
                right[contact+i] += v


compose()
paper_sound()
stereo = array('f',[0])*(samples*2)
stereo[::2], stereo[1::2] = left,right
stereo.tofile(sys.stdout.buffer)
