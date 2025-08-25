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
  const [degree, setDegree] = useState(null) // 1..5
  const [playMode, setPlayMode] = useState(PLAY_MODES.SUSTAIN)

  // Synth params
  const [attack, setAttack] = useState(0.02)
  const [decay, setDecay] = useState(0.15)
  const [sustain, setSustain] = useState(0.6)
  const [release, setRelease] = useState(0.8)
  const [cutoff, setCutoff] = useState(1200)
  const [resonance, setResonance] = useState(0.2)

  const engine = useMemo(() => new SynthEngine(), [])

  useEffect(() => {
    engine.setEnvelope({ attack, decay, sustain, release })
  }, [attack, decay, sustain, release, engine])

  useEffect(() => {
    engine.setFilter({ frequency: cutoff, resonance })
  }, [cutoff, resonance, engine])

  useEffect(() => {
    engine.setPlayMode(playMode)
  }, [playMode, engine])

  useEffect(() => {
    if (degree) {
      engine.updateDegree(degree)
    } else {
      engine.stop()
    }
  }, [degree, engine])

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
          setDetectedFingers(data.fingerCount)
          const deg = Math.min(5, Math.max(0, data.fingerCount))
          setDegree(deg >= 1 ? deg : null)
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
            <Knob label="Attack" min={0.001} max={2} step={0.001} value={attack} onChange={setAttack} format={(v)=>v.toFixed(3)} />
            <Knob label="Decay" min={0.01} max={2} step={0.001} value={decay} onChange={setDecay} format={(v)=>v.toFixed(3)} />
            <Knob label="Sustain" min={0} max={1} step={0.001} value={sustain} onChange={setSustain} format={(v)=>v.toFixed(3)} />
            <Knob label="Release" min={0.01} max={4} step={0.001} value={release} onChange={setRelease} format={(v)=>v.toFixed(3)} />
            <Knob label="Cutoff" min={100} max={8000} step={1} value={cutoff} onChange={setCutoff} format={(v)=>`${Math.round(v)} Hz`} />
            <Knob label="Res" min={0} max={1} step={0.001} value={resonance} onChange={setResonance} format={(v)=>v.toFixed(2)} />
          </div>
          <div className="readout">
            Fingers: {detectedFingers} | Degree: {degree ?? '-'}
          </div>
          <p className="hint">Show 1-5 fingers to select I–V chords (C major). Use the dropdown to change playback mode.</p>
        </aside>
      </div>
    </div>
  )
}

export default App
