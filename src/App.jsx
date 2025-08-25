import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import { initHandLandmarker, runHandTracking } from './lib/handTracking'
import { SynthEngine, PLAY_MODES } from './lib/synthEngine'
import Knob from './components/Knob'

function App() {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const [cameraOn, setCameraOn] = useState(false)
  const [status, setStatus] = useState('idle')
  const [fps, setFps] = useState(0)
  const [detectedFingers, setDetectedFingers] = useState(0)
  const [degree, setDegree] = useState(null) // 1..7
  const [extensions, setExtensions] = useState({ seventh: false, ninth: false })
  const [mappedControl, setMappedControl] = useState(null) // control id to map hand position
  const [playMode, setPlayMode] = useState(PLAY_MODES.SUSTAIN)

  // Synth params
  const [attack, setAttack] = useState(0.02)
  const [decay, setDecay] = useState(0.15)
  const [sustain, setSustain] = useState(0.6)
  const [release, setRelease] = useState(0.8)
  const [cutoff, setCutoff] = useState(1200)
  const [resonance, setResonance] = useState(0.2)
  const [oscType, setOscType] = useState('sawtooth')
  const [volume, setVolume] = useState(-10)
  const [reverb, setReverb] = useState(0.15)
  const [delayMix, setDelayMix] = useState(0.0)

  const engine = useMemo(() => new SynthEngine(), [])

  useEffect(() => {
    engine.setEnvelope({ attack, decay, sustain, release })
  }, [attack, decay, sustain, release, engine])

  useEffect(() => {
    engine.setFilter({ frequency: cutoff, resonance })
  }, [cutoff, resonance, engine])

  useEffect(() => {
    engine.setSynth({ oscType, volume, reverb, delayMix })
  }, [oscType, volume, reverb, delayMix, engine])

  useEffect(() => {
    engine.setPlayMode(playMode)
  }, [playMode, engine])

  useEffect(() => {
    if (degree) {
      engine.updateDegree(degree, extensions)
    } else {
      engine.stop()
    }
  }, [degree, extensions, engine])

  const start = async () => {
    if (cameraOn) return
    setStatus('loading')
    try {
      // user gesture to resume audio
      await engine.ensureStarted()
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } })
      if (!videoRef.current) return
      videoRef.current.srcObject = stream
      await videoRef.current.play()

      const hand = await initHandLandmarker()
      setStatus('running')
      setCameraOn(true)
      await runHandTracking({
        video: videoRef.current,
        canvas: canvasRef.current,
        handLandmarker: hand,
        onFrame: (data) => {
          setFps(data.fps)
          // Identify primary (leftmost) as chord hand, secondary as modifier
          const hands = data.hands || []
          if (hands.length === 0) {
            setDetectedFingers(0); setDegree(null); setExtensions({ seventh: false, ninth: false });
            return
          }
          const sorted = [...hands].sort((a,b)=>a.pos.x - b.pos.x)
          const chordHand = sorted[0]
          const modHand = sorted[1]
          setDetectedFingers(chordHand.fingers)
          // Map 1..7 degrees with special mapping for vi and vii
          let deg = null
          if (chordHand.fingers >= 1 && chordHand.fingers <= 5) deg = chordHand.fingers
          // Override using explicit combo flags for pinky / ring
          const combo = chordHand.combo || {}
          if (combo.pinky && !combo.index && !combo.middle && !combo.ring) deg = 6
          if (combo.pinky && combo.ring && !combo.index && !combo.middle) deg = 7

          // Extensions via second hand
          let ex = { seventh: false, ninth: false }
          if (modHand) {
            if (modHand.fingers >= 1) ex.seventh = true
            if (modHand.fingers >= 2) ex.ninth = true
            // Hand position mapping to selected control
            if (mappedControl) {
              const y = 1 - modHand.pos.y // top=1 bottom=0
              applyMapping(mappedControl, y)
            }
          }
          setExtensions(ex)
          setDegree(deg)
        },
      })
    } catch (err) {
      console.error(err)
      setStatus('error')
    }
  }

  const stop = () => {
    if (!cameraOn) return
    const video = videoRef.current
    if (video && video.srcObject) {
      for (const track of video.srcObject.getTracks()) track.stop()
      video.srcObject = null
    }
    setCameraOn(false)
    setStatus('idle')
    setDegree(null)
  }

  const applyMapping = (controlId, norm) => {
    // norm 0..1
    const lerp = (a,b,t)=>a+(b-a)*t
    switch (controlId) {
      case 'attack': setAttack(lerp(0.001, 2, norm)); break
      case 'decay': setDecay(lerp(0.01, 2, norm)); break
      case 'sustain': setSustain(lerp(0, 1, norm)); break
      case 'release': setRelease(lerp(0.01, 4, norm)); break
      case 'cutoff': setCutoff(lerp(100, 8000, norm)); break
      case 'resonance': setResonance(lerp(0, 1, norm)); break
      case 'reverb': setReverb(lerp(0, 1, norm)); break
      case 'delayMix': setDelayMix(lerp(0, 0.7, norm)); break
      case 'volume': setVolume(lerp(-24, 0, norm)); break
    }
  }

  const onKnobContext = (id, e) => {
    e.preventDefault()
    if (mappedControl === id) setMappedControl(null)
    else setMappedControl(id)
  }

  const applyPreset = (preset) => {
    setOscType(preset.oscType)
    setAttack(preset.attack); setDecay(preset.decay); setSustain(preset.sustain); setRelease(preset.release)
    setCutoff(preset.cutoff); setResonance(preset.resonance)
    setReverb(preset.reverb); setDelayMix(preset.delayMix); setVolume(preset.volume)
  }

  const presets = [
    { name: 'Soft Pad', oscType: 'sawtooth', attack: 0.4, decay: 0.6, sustain: 0.8, release: 2.5, cutoff: 1800, resonance: 0.25, reverb: 0.35, delayMix: 0.1, volume: -14 },
    { name: 'Pluck', oscType: 'square', attack: 0.005, decay: 0.15, sustain: 0.2, release: 0.25, cutoff: 4200, resonance: 0.15, reverb: 0.1, delayMix: 0.25, volume: -10 },
    { name: 'Warm', oscType: 'triangle', attack: 0.02, decay: 0.3, sustain: 0.6, release: 1.2, cutoff: 2500, resonance: 0.3, reverb: 0.25, delayMix: 0.05, volume: -12 },
  ]

  return (
    <div className="app">
      <header className="topbar">
        <h1>GestureMusic</h1>
        <div className="controls">
          {!cameraOn ? (
            <button className="primary" onClick={start}>
              Start Camera
            </button>
          ) : (
            <button onClick={stop}>Stop</button>
          )}
          <label className="mode">
            Mode
            <select value={playMode} onChange={(e) => setPlayMode(e.target.value)}>
              <option value={PLAY_MODES.ONCE}>Play once</option>
              <option value={PLAY_MODES.SUSTAIN}>Sustain</option>
              <option value={PLAY_MODES.ARPEGGIATE}>Arpeggiate</option>
            </select>
          </label>
          <label className="mode">
            Preset
            <select defaultValue="" onChange={(e)=>{ const p = presets.find(pr=>pr.name===e.target.value); if (p) applyPreset(p) }}>
              <option value="" disabled>Select</option>
              {presets.map(p=> <option key={p.name} value={p.name}>{p.name}</option>)}
            </select>
          </label>
          <div className="status">{status === 'running' ? `${fps.toFixed(0)} fps` : status}</div>
        </div>
      </header>

      <div className="stage">
        <div className="video-wrap">
          <video ref={videoRef} playsInline muted className="video" />
          <canvas ref={canvasRef} className="overlay" />
        </div>

        <aside className="synth">
          <div className="knob-grid">
            <div onContextMenu={(e)=>onKnobContext('attack', e)}><Knob label={`Attack${mappedControl==='attack'?' •':''}`} min={0.001} max={2} step={0.001} value={attack} onChange={setAttack} format={(v)=>v.toFixed(3)} /></div>
            <div onContextMenu={(e)=>onKnobContext('decay', e)}><Knob label={`Decay${mappedControl==='decay'?' •':''}`} min={0.01} max={2} step={0.001} value={decay} onChange={setDecay} format={(v)=>v.toFixed(3)} /></div>
            <div onContextMenu={(e)=>onKnobContext('sustain', e)}><Knob label={`Sustain${mappedControl==='sustain'?' •':''}`} min={0} max={1} step={0.001} value={sustain} onChange={setSustain} format={(v)=>v.toFixed(3)} /></div>
            <div onContextMenu={(e)=>onKnobContext('release', e)}><Knob label={`Release${mappedControl==='release'?' •':''}`} min={0.01} max={4} step={0.001} value={release} onChange={setRelease} format={(v)=>v.toFixed(3)} /></div>
            <div onContextMenu={(e)=>onKnobContext('cutoff', e)}><Knob label={`Cutoff${mappedControl==='cutoff'?' •':''}`} min={100} max={8000} step={1} value={cutoff} onChange={setCutoff} format={(v)=>`${Math.round(v)} Hz`} /></div>
            <div onContextMenu={(e)=>onKnobContext('resonance', e)}><Knob label={`Res${mappedControl==='resonance'?' •':''}`} min={0} max={1} step={0.001} value={resonance} onChange={setResonance} format={(v)=>v.toFixed(2)} /></div>
            <div onContextMenu={(e)=>onKnobContext('reverb', e)}><Knob label={`Reverb${mappedControl==='reverb'?' •':''}`} min={0} max={1} step={0.001} value={reverb} onChange={setReverb} format={(v)=>v.toFixed(2)} /></div>
            <div onContextMenu={(e)=>onKnobContext('delayMix', e)}><Knob label={`Delay${mappedControl==='delayMix'?' •':''}`} min={0} max={0.7} step={0.001} value={delayMix} onChange={setDelayMix} format={(v)=>v.toFixed(2)} /></div>
            <div>
              <label className="mode">Waveform
                <select value={oscType} onChange={(e)=>setOscType(e.target.value)}>
                  <option value="sine">sine</option>
                  <option value="triangle">triangle</option>
                  <option value="sawtooth">saw</option>
                  <option value="square">square</option>
                </select>
              </label>
            </div>
            <div onContextMenu={(e)=>onKnobContext('volume', e)}><Knob label={`Vol${mappedControl==='volume'?' •':''}`} min={-24} max={0} step={0.1} value={volume} onChange={setVolume} format={(v)=>`${v.toFixed(1)} dB`} /></div>
          </div>
          <div className="readout">
            Fingers: {detectedFingers} | Degree: {degree ?? '-'} | Ext: {extensions.seventh?'7':''}{extensions.ninth?'9':''}
          </div>
          <p className="hint">Show 1-5 fingers to select I–V chords (C major). Use the dropdown to change playback mode.</p>
        </aside>
      </div>
    </div>
  )
}

export default App
