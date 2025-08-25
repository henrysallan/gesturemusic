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
  const [mapAxis, setMapAxis] = useState('y') // y or x
  const [mapInvert, setMapInvert] = useState(false)
  const [mapValue, setMapValue] = useState(null) // 0..1 when active
  const [mapHandPos, setMapHandPos] = useState(null) // {x,y}
  const [handsCount, setHandsCount] = useState(0)
  const [handData, setHandData] = useState([]) // Full hand tracking data for debug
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
  const [bpm, setBpm] = useState(120)
  const [keyRoot, setKeyRoot] = useState('C')
  const [scaleMode, setScaleMode] = useState('major')
  const [inversion, setInversion] = useState('root') // root, first, second, random
  const [arpPattern, setArpPattern] = useState('up') // up, down, updown, random
  const [chorusWet, setChorusWet] = useState(0)
  const [chorusRate, setChorusRate] = useState(1.6)
  const [phaserWet, setPhaserWet] = useState(0)
  const [phaserFreq, setPhaserFreq] = useState(0.5)
  const [tremoloWet, setTremoloWet] = useState(0)
  const [tremoloRate, setTremoloRate] = useState(4)
  const [distortionWet, setDistortionWet] = useState(0)
  const [distortionAmount, setDistortionAmount] = useState(0.2)
  
  // Octave transposition control
  const [octaveMin, setOctaveMin] = useState(-2) // minimum octaves down
  const [octaveMax, setOctaveMax] = useState(2)  // maximum octaves up
  const [currentOctave, setCurrentOctave] = useState(0) // current octave shift

  // Use refs for values that need to be accessed in the hand tracking callback
  const mappedControlRef = useRef(mappedControl)
  const mapAxisRef = useRef(mapAxis)
  const mapInvertRef = useRef(mapInvert)

  const engine = useMemo(() => new SynthEngine(), [])

  // Update refs when state changes
  useEffect(() => {
    mappedControlRef.current = mappedControl
    mapAxisRef.current = mapAxis
    mapInvertRef.current = mapInvert
  }, [mappedControl, mapAxis, mapInvert])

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
    engine.setArpBpm(bpm)
  }, [bpm, engine])

  useEffect(() => {
    engine.setArpPattern(arpPattern)
  }, [arpPattern, engine])

  useEffect(() => {
    engine.setInversion(inversion)
  }, [inversion, engine])

  useEffect(() => {
    engine.setKey({ root: keyRoot, mode: scaleMode })
  }, [keyRoot, scaleMode, engine])

  useEffect(() => {
    engine.setOctaveShift(currentOctave)
  }, [currentOctave, engine])

  useEffect(() => {
    engine.setEffects({ chorusWet, chorusRate, phaserWet, phaserFreq, tremoloWet, tremoloRate, distortionWet, distortionAmount })
  }, [chorusWet, chorusRate, phaserWet, phaserFreq, tremoloWet, tremoloRate, distortionWet, distortionAmount, engine])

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
          setHandsCount(hands.length)
          setHandData(hands) // Store for debug display
          if (hands.length === 0) {
            setDetectedFingers(0); setDegree(null); setExtensions({ seventh: false, ninth: false })
            setMapValue(null); setMapHandPos(null)
            return
          }
          
          // Stable hand assignment: first hand detected = chord hand, others = extension hands
          // This prevents the chord hand from switching when you add/remove a second hand
          const chordHand = hands[0] // Always use the first detected hand for chords and mapping
          const modHand = hands.length >= 2 ? hands[1] : null // Second hand (if any) adds extensions
          
          // Debug hand detection
          console.log(`Hands detected: ${hands.length}`);
          if (hands.length >= 2) {
            console.log(`Stable assignment: chord(${chordHand?.pos.x.toFixed(3)}) extension(${modHand?.pos.x.toFixed(3)})`);
            console.log(`Handedness: chord(${chordHand?.handedness}) extension(${modHand?.handedness})`);
            console.log(`Using for mapping: chordHand=${!!chordHand}, mappedControl=${mappedControlRef.current}`);
          }
          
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
            
            // Octave transposition based on second hand Y position
            // Y position 0.5 = middle (0 octaves), 0 = lowest, 1 = highest
            const octaveRange = octaveMax - octaveMin
            const normalizedPos = 1 - modHand.pos.y // Invert Y so up = higher octaves
            const octaveShift = octaveMin + (normalizedPos * octaveRange)
            const roundedOctave = Math.round(octaveShift)
            setCurrentOctave(roundedOctave)
            
            console.log(`Octave mapping: Y=${modHand.pos.y.toFixed(3)}, normalized=${normalizedPos.toFixed(3)}, shift=${octaveShift.toFixed(2)}, rounded=${roundedOctave}`);
          } else {
            // Reset octave when second hand is removed
            setCurrentOctave(0)
          }
          
          // Hand position mapping - use chord hand (primary hand)
          console.log(`MAPPING DEBUG: mappedControl=${mappedControlRef.current}, chordHand=${!!chordHand}, handData.length=${handData.length}`)
          if (mappedControlRef.current && chordHand) {
            let val = mapAxisRef.current === 'y' ? (1 - chordHand.pos.y) : chordHand.pos.x
            if (mapInvertRef.current) val = 1 - val
            val = Math.min(1, Math.max(0, val))
            console.log(`MAPPING: ${mappedControlRef.current} = ${val.toFixed(3)} (chord hand pos: ${chordHand.pos.x.toFixed(3)}, ${chordHand.pos.y.toFixed(3)}, axis: ${mapAxisRef.current})`);
            applyMapping(mappedControlRef.current, val)
            setMapValue(val)
            setMapHandPos(chordHand.pos)
          } else {
            console.log(`MAPPING SKIP: mappedControl=${mappedControlRef.current}, chordHand=${!!chordHand}`)
            setMapValue(null)
            setMapHandPos(null)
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
      case 'bpm': setBpm(Math.round(lerp(60, 180, norm))); break
      case 'chorusWet': setChorusWet(lerp(0, 1, norm)); break
      case 'chorusRate': setChorusRate(lerp(0.1, 5, norm)); break
      case 'phaserWet': setPhaserWet(lerp(0, 1, norm)); break
      case 'phaserFreq': setPhaserFreq(lerp(0.1, 2, norm)); break
      case 'tremoloWet': setTremoloWet(lerp(0, 1, norm)); break
      case 'tremoloRate': setTremoloRate(lerp(0.5, 12, norm)); break
      case 'distortionWet': setDistortionWet(lerp(0, 1, norm)); break
      case 'distortionAmount': setDistortionAmount(lerp(0, 1, norm)); break
    }
  }

  // Monitor mappedControl state changes
  useEffect(() => {
    console.log('*** mappedControl state changed to:', mappedControl);
  }, [mappedControl]);

  const onKnobContext = (id, e) => {
    e.preventDefault()
    console.log('Right-click on knob:', id, 'current mappedControl:', mappedControl);
    if (mappedControl === id) {
      setMappedControl(null)
      console.log('Unmapped control');
    } else {
      setMappedControl(id)
      console.log('Mapped control to:', id);
    }
    console.log('After mapping update - mappedControl state should become:', mappedControl === id ? null : id);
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
          <label className="mode">
            Key
            <select value={keyRoot} onChange={(e)=>setKeyRoot(e.target.value)}>
              {['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'].map(k=> <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <label className="mode">
            Scale
            <select value={scaleMode} onChange={(e)=>setScaleMode(e.target.value)}>
              <option value="major">Major</option>
              <option value="minor">Minor</option>
            </select>
          </label>
          <label className="mode">
            Inversion
            <select value={inversion} onChange={(e)=>setInversion(e.target.value)}>
              <option value="root">Root</option>
              <option value="first">1st</option>
              <option value="second">2nd</option>
              <option value="random">Random</option>
            </select>
          </label>
          <label className="mode">
            Arp
            <select value={arpPattern} onChange={(e)=>setArpPattern(e.target.value)}>
              <option value="up">Up</option>
              <option value="down">Down</option>
              <option value="updown">Up-Down</option>
              <option value="random">Random</option>
            </select>
          </label>
          <div className="status">{status === 'running' ? `${fps.toFixed(0)} fps` : status}</div>
        </div>
      </header>

      <div className="stage">
        <div className="video-wrap">
          <video ref={videoRef} playsInline muted className="video" />
          <canvas ref={canvasRef} className="overlay" />
          {mappedControl && (
            <div className="hud">Mapped: {mappedControl} ({mapAxis}{mapInvert?'•inv':''}) {mapValue!=null?`· ${(mapValue*100).toFixed(0)}%`:''}</div>
          )}
          {mapValue != null && mapHandPos && (
            <div className="map-visual">
              <div className={`map-line ${mapAxis==='y' ? 'h' : 'v'}`} style={mapAxis==='y' ? { top: `${(1-mapValue)*100}%` } : { left: `${mapValue*100}%` }} />
              <div className="map-dot" style={{ left: `${mapHandPos.x*100}%`, top: `${mapHandPos.y*100}%` }} />
            </div>
          )}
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
            <div onContextMenu={(e)=>onKnobContext('bpm', e)}><Knob label={`BPM${mappedControl==='bpm'?' •':''}`} min={60} max={180} step={1} value={bpm} onChange={setBpm} format={(v)=>`${Math.round(v)}`} /></div>
            <div onContextMenu={(e)=>onKnobContext('chorusWet', e)}><Knob label={`Chorus${mappedControl==='chorusWet'?' •':''}`} min={0} max={1} step={0.001} value={chorusWet} onChange={setChorusWet} format={(v)=>v.toFixed(2)} /></div>
            <div onContextMenu={(e)=>onKnobContext('chorusRate', e)}><Knob label={`ChRate${mappedControl==='chorusRate'?' •':''}`} min={0.1} max={5} step={0.01} value={chorusRate} onChange={setChorusRate} format={(v)=>v.toFixed(2)} /></div>
            <div onContextMenu={(e)=>onKnobContext('phaserWet', e)}><Knob label={`Phaser${mappedControl==='phaserWet'?' •':''}`} min={0} max={1} step={0.001} value={phaserWet} onChange={setPhaserWet} format={(v)=>v.toFixed(2)} /></div>
            <div onContextMenu={(e)=>onKnobContext('phaserFreq', e)}><Knob label={`PhFreq${mappedControl==='phaserFreq'?' •':''}`} min={0.1} max={2} step={0.01} value={phaserFreq} onChange={setPhaserFreq} format={(v)=>v.toFixed(2)} /></div>
            <div onContextMenu={(e)=>onKnobContext('tremoloWet', e)}><Knob label={`Trem${mappedControl==='tremoloWet'?' •':''}`} min={0} max={1} step={0.001} value={tremoloWet} onChange={setTremoloWet} format={(v)=>v.toFixed(2)} /></div>
            <div onContextMenu={(e)=>onKnobContext('tremoloRate', e)}><Knob label={`TrRate${mappedControl==='tremoloRate'?' •':''}`} min={0.5} max={12} step={0.01} value={tremoloRate} onChange={setTremoloRate} format={(v)=>v.toFixed(2)} /></div>
            <div onContextMenu={(e)=>onKnobContext('distortionWet', e)}><Knob label={`Dist${mappedControl==='distortionWet'?' •':''}`} min={0} max={1} step={0.001} value={distortionWet} onChange={setDistortionWet} format={(v)=>v.toFixed(2)} /></div>
            <div onContextMenu={(e)=>onKnobContext('distortionAmount', e)}><Knob label={`DiAmt${mappedControl==='distortionAmount'?' •':''}`} min={0} max={1} step={0.001} value={distortionAmount} onChange={setDistortionAmount} format={(v)=>v.toFixed(2)} /></div>
          </div>
          {mappedControl && (
            <div className="mapping-controls">
              <label className="mode">Map Axis
                <select value={mapAxis} onChange={(e)=>setMapAxis(e.target.value)}>
                  <option value="y">Vertical</option>
                  <option value="x">Horizontal</option>
                </select>
              </label>
              <label className="mode">Invert
                <input type="checkbox" checked={mapInvert} onChange={(e)=>setMapInvert(e.target.checked)} />
              </label>
            </div>
          )}
          
          <div className="octave-controls">
            <h4>Octave Transposition (Second Hand)</h4>
            <div style={{display: 'flex', gap: '10px', alignItems: 'center'}}>
              <label className="mode">Min Octaves
                <select value={octaveMin} onChange={(e)=>setOctaveMin(parseInt(e.target.value))}>
                  <option value="-3">-3</option>
                  <option value="-2">-2</option>
                  <option value="-1">-1</option>
                </select>
              </label>
              <label className="mode">Max Octaves
                <select value={octaveMax} onChange={(e)=>setOctaveMax(parseInt(e.target.value))}>
                  <option value="1">+1</option>
                  <option value="2">+2</option>
                  <option value="3">+3</option>
                </select>
              </label>
              <div style={{color: currentOctave === 0 ? 'gray' : 'lime'}}>
                Current: {currentOctave >= 0 ? '+' : ''}{currentOctave}
              </div>
            </div>
          </div>
          
          <div className="readout">
            Fingers: {detectedFingers} | Degree: {degree ?? '-'} | Ext: {extensions.seventh?'7':''}{extensions.ninth?'9':''} | Hands: {handsCount} | Mapped: {mappedControl || 'none'} | Octave: {currentOctave >= 0 ? '+' : ''}{currentOctave}
          </div>
          
          {/* Debug Panel */}
          {handData.length > 0 && (
            <div className="debug-panel">
              <h4>Hand Tracking Debug</h4>
              <div className="mapping-status">
                {mappedControl ? (
                  handData.length >= 1 ? 
                    <div style={{color: 'lime'}}>✓ Mapping ACTIVE: {mappedControl} ({handData.length} hand{handData.length>1?'s':''} detected)</div> :
                    <div style={{color: 'red'}}>✗ No hands detected</div>
                ) : (
                  <div style={{color: 'gray'}}>No control mapped (right-click a knob)</div>
                )}
              </div>
              <div className="hand-assignment">
                <div><strong>Hand Assignment Logic:</strong></div>
                <div>• First hand detected → Chord + Mapping control</div>
                <div>• Second hand (if present) → Chord extensions + Octave transposition</div>
                <div>• This keeps the same hand controlling chords even when adding/removing the second hand</div>
              </div>
              {handData.map((hand, idx) => {
                const isChordHand = idx === 0;
                const isMappingHand = mappedControl && (idx === 0); // chord hand also does mapping
                
                return (
                  <div key={idx} className="hand-debug">
                    <div className="hand-header">
                      Hand {idx + 1} ({hand.handedness}) 
                      {isChordHand && ' 🎵Chord+Mapping'}
                      {idx === 1 && ' ➕Extensions+Octave'}
                    </div>
                    <div className="hand-details">
                      <div>Position: ({hand.pos.x.toFixed(3)}, {hand.pos.y.toFixed(3)})</div>
                      <div>Fingers: {hand.fingers}</div>
                      <div>Finger states: I:{hand.combo?.index?'✓':'✗'} M:{hand.combo?.middle?'✓':'✗'} R:{hand.combo?.ring?'✓':'✗'} P:{hand.combo?.pinky?'✓':'✗'}</div>
                      {idx === 1 && (
                        <div className="octave-debug">
                          <div>→ Octave control: Y={hand.pos.y.toFixed(3)} → {currentOctave >= 0 ? '+' : ''}{currentOctave} octaves</div>
                        </div>
                      )}
                      {isMappingHand && (
                        <div className="mapping-debug">
                          <div>→ Mapped to: {mappedControlRef.current}</div>
                          <div>→ Raw value: {mapAxisRef.current === 'y' ? (1 - hand.pos.y).toFixed(3) : hand.pos.x.toFixed(3)}</div>
                          <div>→ Final value: {mapValue?.toFixed(3) || 'null'}</div>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          
          <p className="hint">Show 1-5 fingers to select I–V chords (C major). Use the dropdown to change playback mode.</p>
        </aside>
      </div>
    </div>
  )
}

export default App
