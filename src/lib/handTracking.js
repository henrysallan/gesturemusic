import { FilesetResolver, HandLandmarker, DrawingUtils } from '@mediapipe/tasks-vision'

let handLandmarker

export async function initHandLandmarker() {
  if (handLandmarker) return handLandmarker
  const filesetResolver = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
  )
  handLandmarker = await HandLandmarker.createFromOptions(filesetResolver, {
    baseOptions: {
      modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
    },
  numHands: 2,
    runningMode: 'VIDEO',
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.6,
  })
  return handLandmarker
}

export async function runHandTracking({ video, canvas, handLandmarker, onFrame }) {
  const ctx = canvas.getContext('2d')
  const draw = new DrawingUtils(ctx)
  let lastTime = performance.now()

  const render = () => {
    if (video.readyState >= 2) {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const now = performance.now()
      const results = handLandmarker.detectForVideo(video, now)
      const hands = []
      if (results?.landmarks?.length) {
        for (let h = 0; h < results.landmarks.length; h++) {
          const lm = results.landmarks[h]
          const handedness = results.handedness?.[h]?.[0]?.categoryName || 'Unknown'
          draw.drawConnectors(lm, HandLandmarker.HAND_CONNECTIONS, { color: '#4cc9f0', lineWidth: 2 })
          draw.drawLandmarks(lm, { color: '#b5179e', radius: 2 })
          const fingers = countFingers(lm)
          const { x, y } = palmCenter(lm)
          const combo = fingerCombo(lm)
          hands.push({ fingers, handedness, pos: { x, y }, combo })
        }
      }
      const dt = now - lastTime
      lastTime = now
  onFrame?.({ fps: 1000 / Math.max(1, dt), hands })
    }
    requestAnimationFrame(render)
  }
  render()
}

// Simple finger counting heuristic based on y-position of fingertip vs MCP for each finger (assuming upright hand)
function countFingers(lm) {
  // Indices per MediaPipe hand
  const fingerTips = [4, 8, 12, 16, 20]
  const fingerBases = [2, 5, 9, 13, 17]
  let count = 0
  for (let i = 0; i < 5; i++) {
    const tip = lm[fingerTips[i]]
    const base = lm[fingerBases[i]]
    if (!tip || !base) continue
    // For camera feed, smaller y is up. Consider finger extended if tip is above base by a threshold
    if (tip.y + 0.04 < base.y) count += 1
  }
  // Clamp to 0..5
  return Math.max(0, Math.min(5, count))
}

function palmCenter(lm) {
  // average of wrist(0) and MCPs 5,9,13,17
  const idxs = [0, 5, 9, 13, 17]
  let x = 0, y = 0
  for (const i of idxs) { x += lm[i].x; y += lm[i].y }
  x /= idxs.length; y /= idxs.length
  return { x, y }
}

function fingerCombo(lm) {
  // Boolean map of extended state for each finger, index..pinky
  const tips = [8,12,16,20]
  const bases = [5,9,13,17]
  const ext = tips.map((t,i)=> (lm[t].y + 0.04 < lm[bases[i]].y))
  return { index: ext[0], middle: ext[1], ring: ext[2], pinky: ext[3] }
}
