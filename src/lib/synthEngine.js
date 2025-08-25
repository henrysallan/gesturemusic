import * as Tone from 'tone'

export const PLAY_MODES = {
  ONCE: 'once',
  SUSTAIN: 'sustain',
  ARPEGGIATE: 'arpeggiate',
}

export class SynthEngine {
  constructor() {
    this.started = false
    this.mode = PLAY_MODES.SUSTAIN
    this.currentDegree = null
  this.arpeggioIndex = 0
  this.loop = null
  this.arpPattern = 'up' // up | down | updown | random
  this.inversion = 'root' // root | first | second | random
  this.keyRoot = 'C'
  this.scaleMode = 'major' // major | minor
  this.extensions = { seventh: false, ninth: false }
  this.octaveShift = 0 // octave transposition

    this.synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.02, decay: 0.15, sustain: 0.6, release: 0.8 },
    })

  this.filter = new Tone.Filter(1200, 'lowpass', -12)
  this.filter.Q.value = 0.2
  // Effects
  this.distortion = new Tone.Distortion({ distortion: 0.2, wet: 0.0 })
  this.chorus = new Tone.Chorus({ frequency: 1.6, depth: 0.4, feedback: 0.1, wet: 0.0 }).start()
  this.phaser = new Tone.Phaser({ frequency: 0.5, octaves: 3, baseFrequency: 350, wet: 0.0 })
  this.tremolo = new Tone.Tremolo({ frequency: 4, depth: 0.6, wet: 0.0 }).start()
  this.delay = new Tone.FeedbackDelay({ delayTime: 0.25, feedback: 0.25, wet: 0.0 })
  this.reverb = new Tone.Reverb({ decay: 2.5, wet: 0.15 })
  this.volume = new Tone.Volume(-10)

  this.synth.chain(this.filter, this.distortion, this.chorus, this.phaser, this.tremolo, this.delay, this.reverb, this.volume, Tone.Destination)
  }

  async ensureStarted() {
    if (this.started) return
    await Tone.start()
  Tone.Transport.bpm.value = 120
  await Tone.Transport.start()
    this.started = true
  }

  setEnvelope({ attack, decay, sustain, release }) {
    this.synth.set({ envelope: { attack, decay, sustain, release } })
  }

  setFilter({ frequency, resonance }) {
    this.filter.frequency.value = frequency
    this.filter.Q.value = resonance * 20 // scale 0..1 to 0..20-ish
  }

  setSynth({ oscType, volume, reverb, delayMix }) {
    if (oscType) this.synth.set({ oscillator: { type: oscType } })
    if (typeof volume === 'number') this.volume.volume.value = volume
    if (typeof reverb === 'number') this.reverb.wet.value = reverb
    if (typeof delayMix === 'number') this.delay.wet.value = delayMix
  }

  setPlayMode(mode) {
    if (this.mode === mode) return
    this.mode = mode
    // Reset arpeggio state
  this._toggleArp(mode === PLAY_MODES.ARPEGGIATE)
    if (this.currentDegree) this._applyDegree()
  }

  updateDegree(degree, extensions = { seventh: false, ninth: false }) {
    if (this.currentDegree === degree && JSON.stringify(this.extensions) === JSON.stringify(extensions)) return
    this.currentDegree = degree
    this.extensions = extensions
    this._applyDegree()
  }

  _applyDegree() {
    if (!this.currentDegree) return
  let notes = this._triadForDegree(this.currentDegree)
    if (!notes.length) return
    // Add extensions
  const extNotes = this._extensionsForDegree(this.currentDegree, this.extensions)
    notes = notes.concat(extNotes)
  // Apply inversion
  notes = this._applyInversion(notes)
    switch (this.mode) {
      case PLAY_MODES.ONCE:
        this._toggleArp(false)
        this.synth.triggerAttackRelease(notes, 0.5)
        break
      case PLAY_MODES.SUSTAIN:
        this._toggleArp(false)
        this.synth.releaseAll()
        this.synth.triggerAttack(notes)
        break
      case PLAY_MODES.ARPEGGIATE:
        this._toggleArp(true)
        break
    }
  }

  _toggleArp(on) {
    if (!on) {
      if (this.loop) this.loop.mute = true
      return
    }
    if (!this.loop) {
      this.loop = new Tone.Loop((time) => {
        if (!this.currentDegree || this.mode !== PLAY_MODES.ARPEGGIATE) return
        const arr = this._applyInversion(this._triadForDegree(this.currentDegree).concat(this._extensionsForDegree(this.currentDegree, this.extensions)))
        if (!arr.length) return
        const idx = this._nextArpIndex(arr.length)
        const n = arr[idx]
        this.synth.triggerAttackRelease(n, '8n', time)
      }, '8n')
      this.loop.start(0)
    }
    this.loop.mute = false
  }

  _nextArpIndex(len) {
    if (len <= 0) return 0
    switch (this.arpPattern) {
      case 'down':
        this.arpeggioIndex = (this.arpeggioIndex - 1 + len) % len
        return this.arpeggioIndex
      case 'updown': {
        if (this._dir == null) this._dir = 1
        if (this.arpeggioIndex <= 0) this._dir = 1
        if (this.arpeggioIndex >= len - 1) this._dir = -1
        this.arpeggioIndex += this._dir
        return this.arpeggioIndex
      }
      case 'random':
        this.arpeggioIndex = Math.floor(Math.random() * len)
        return this.arpeggioIndex
      case 'up':
      default:
        this.arpeggioIndex = (this.arpeggioIndex + 1) % len
        return this.arpeggioIndex
    }
  }

  stop() {
    this._toggleArp(false)
    this.synth.releaseAll()
    this.currentDegree = null
  }

  setArpBpm(bpm) {
    Tone.Transport.bpm.value = bpm
  }

  setArpPattern(pattern) {
    this.arpPattern = pattern
  }

  setOctaveShift(octaves) {
    this.octaveShift = octaves
  }

  setInversion(inv) {
    this.inversion = inv
  }

  setKey({ root, mode }) {
    if (root) this.keyRoot = root
    if (mode) this.scaleMode = mode
  }

  setEffects({
    chorusWet, chorusRate,
    phaserWet, phaserFreq,
    tremoloWet, tremoloRate,
    distortionWet, distortionAmount,
  } = {}) {
    if (typeof chorusWet === 'number') this.chorus.wet.value = chorusWet
    if (typeof chorusRate === 'number') this.chorus.frequency.value = chorusRate
    if (typeof phaserWet === 'number') this.phaser.wet.value = phaserWet
    if (typeof phaserFreq === 'number') this.phaser.frequency.value = phaserFreq
    if (typeof tremoloWet === 'number') this.tremolo.wet.value = tremoloWet
    if (typeof tremoloRate === 'number') this.tremolo.frequency.value = tremoloRate
    if (typeof distortionWet === 'number') this.distortion.wet.value = distortionWet
    if (typeof distortionAmount === 'number') this.distortion.distortion = distortionAmount
  }

  // Theory helpers
  _scaleSemitones() {
    return this.scaleMode === 'minor' ? [0,2,3,5,7,8,10] : [0,2,4,5,7,9,11]
  }

  _rootSemitone() {
    const map = { C:0,'C#':1,Db:1, D:2,'D#':3,Eb:3, E:4, F:5,'F#':6,Gb:6, G:7,'G#':8,Ab:8, A:9,'A#':10,Bb:10, B:11 }
    return map[this.keyRoot] ?? 0
  }

  _triadForDegree(degree) {
    const scale = this._scaleSemitones()
    const rootSemi = this._rootSemitone()
    const baseMidiC4 = 60
    const baseMidi = baseMidiC4 + rootSemi
    const d = ((degree - 1) % 7 + 7) % 7
    const degIdxs = [d, d+2, d+4]
    const notesMidi = degIdxs.map((idx) => {
      const wrap = Math.floor(idx / 7)
      const scaleIdx = idx % 7
      return baseMidi + scale[scaleIdx] + 12*wrap + (this.octaveShift * 12) // Apply octave shift
    })
    return notesMidi.map(n => Tone.Frequency(n, 'midi').toNote())
  }

  _extensionsForDegree(degree, extensions) {
    const out = []
    if (!extensions) return out
    const scale = this._scaleSemitones()
    const rootSemi = this._rootSemitone()
    const baseMidi = 60 + rootSemi
    const d = ((degree - 1) % 7 + 7) % 7
    const addScaleDeg = (offset, octaveAdd=0) => {
      const idx = d + offset
      const wrap = Math.floor(idx / 7)
      const scaleIdx = idx % 7
      const midi = baseMidi + scale[scaleIdx] + 12*(wrap + octaveAdd) + (this.octaveShift * 12) // Apply octave shift
      return Tone.Frequency(midi, 'midi').toNote()
    }
    if (extensions.seventh) out.push(addScaleDeg(6))
    if (extensions.ninth) out.push(addScaleDeg(1, 1))
    return out
  }

  _applyInversion(notes) {
    let inv = this.inversion
    if (inv === 'random') inv = ['root','first','second'][Math.floor(Math.random()*3)]
    if (inv === 'first') {
      const n = notes.slice()
      n.push(Tone.Frequency(n.shift()).transpose(12).toNote())
      return n
    }
    if (inv === 'second') {
      const n = notes.slice()
      n.push(Tone.Frequency(n.shift()).transpose(12).toNote())
      n.push(Tone.Frequency(n.shift()).transpose(12).toNote())
      return n
    }
    return notes
  }
}

