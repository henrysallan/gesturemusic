import * as Tone from 'tone'

export const PLAY_MODES = {
  ONCE: 'once',
  SUSTAIN: 'sustain',
  ARPEGGIATE: 'arpeggiate',
}

// Map degree (1..5) to triad notes in C major (I–V)
const DEGREE_TO_TRIAD = {
  1: ['C4', 'E4', 'G4'],
  2: ['D4', 'F4', 'A4'],
  3: ['E4', 'G4', 'B4'],
  4: ['F4', 'A4', 'C5'],
  5: ['G4', 'B4', 'D5'],
}

export class SynthEngine {
  constructor() {
    this.started = false
    this.mode = PLAY_MODES.SUSTAIN
    this.currentDegree = null
    this.arpeggioIndex = 0
    this.arpeggioTimer = null

    this.synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.02, decay: 0.15, sustain: 0.6, release: 0.8 },
    })

    this.filter = new Tone.Filter(1200, 'lowpass', -12)
    this.filter.Q.value = 0.2
    this.synth.connect(this.filter)
    this.filter.toDestination()
  }

  async ensureStarted() {
    if (this.started) return
    await Tone.start()
    await Tone.getTransport().start()
    this.started = true
  }

  setEnvelope({ attack, decay, sustain, release }) {
    this.synth.set({ envelope: { attack, decay, sustain, release } })
  }

  setFilter({ frequency, resonance }) {
    this.filter.frequency.value = frequency
    this.filter.Q.value = resonance * 20 // scale 0..1 to 0..20-ish
  }

  setPlayMode(mode) {
    if (this.mode === mode) return
    this.mode = mode
    // Reset arpeggio state
    this._clearArp()
    if (this.currentDegree) this._applyDegree()
  }

  updateDegree(degree) {
    if (this.currentDegree === degree) return
    this.currentDegree = degree
    this._applyDegree()
  }

  _applyDegree() {
    if (!this.currentDegree) return
    const notes = DEGREE_TO_TRIAD[this.currentDegree]
    if (!notes) return
    switch (this.mode) {
      case PLAY_MODES.ONCE:
        this._clearArp()
        this.synth.triggerAttackRelease(notes, 0.5)
        break
      case PLAY_MODES.SUSTAIN:
        this._clearArp()
        this.synth.releaseAll()
        this.synth.triggerAttack(notes)
        break
      case PLAY_MODES.ARPEGGIATE:
        this._startArp(notes)
        break
    }
  }

  _startArp(notes) {
    this._clearArp()
    let i = 0
    const tick = () => {
      if (!this.currentDegree || this.mode !== PLAY_MODES.ARPEGGIATE) return
      const n = notes[i % notes.length]
      this.synth.triggerAttackRelease(n, 0.25)
      i++
      this.arpeggioTimer = setTimeout(tick, 200)
    }
    tick()
  }

  _clearArp() {
    if (this.arpeggioTimer) {
      clearTimeout(this.arpeggioTimer)
      this.arpeggioTimer = null
    }
  }

  stop() {
    this._clearArp()
    this.synth.releaseAll()
    this.currentDegree = null
  }
}
