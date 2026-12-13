import { Matrix4, PerspectiveCamera } from "three";

import cvURL from "js-aruco2/src/cv.js?url";
import arucoURL from "js-aruco2/src/aruco.js?url";
import svdURL from "js-aruco2/src/svd.js?url";
import positURL from "js-aruco2/src/posit1.js?url";

// A distribuição para navegadores usa scripts clássicos com dependências ordenadas.
let library;
function loadTracking() {
  library ??= (async () => {
    for (const url of [cvURL, arucoURL, svdURL, positURL]) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = url;
        script.onload = resolve;
        script.onerror = () => reject(new Error("Não foi possível carregar o leitor do marcador."));
        document.head.appendChild(script);
      });
    }
  })().catch(error => { library = null; throw error; });
  return library;
}

// A face preta do marcador mede uma unidade no sistema de coordenadas da mesa.
export function createMarkerAR(container, anchor, size, report) {
  const video = document.createElement("video");
  video.autoplay = video.muted = video.playsInline = true;
  video.className = "table-camera";
  const frame = document.createElement("canvas");
  const ctx = frame.getContext("2d", { willReadFrequently: true });
  let detector;
  const camera = new PerspectiveCamera(50, 1, 0.01, 100);
  const matrix = new Matrix4();
  let solver, stream, disposed = false, active = false, lastFrame = 0, lastSeen = 0;

  function stop() {
    active = false;
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    video.remove();
    anchor.visible = true;
    anchor.position.set(0, 0, 0);
    anchor.quaternion.identity();
    anchor.scale.setScalar(1);
  }

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Abre o menu por HTTPS para usar a câmara.");
    const media = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }
    });
    if (disposed) { media.getTracks().forEach(track => track.stop()); return; }
    stream = media;
    video.srcObject = media;
    container.prepend(video);
    await Promise.all([video.play(), loadTracking()]);
    if (disposed) return;
    detector ??= new window.AR.Detector();
    active = true;
    anchor.visible = false;
    lastSeen = 0;
    report("Aponta a câmara ao marcador da mesa, com os quatro cantos visíveis.");
  }

  function update(now) {
    if (!active || now - lastFrame < 65 || !video.videoWidth || video.readyState < 2) return;
    lastFrame = now;
    const aspect = container.clientWidth / container.clientHeight;
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    const w = Math.max(1, Math.round(480 * Math.min(aspect, 1)));
    const h = Math.max(1, Math.round(w / aspect));
    if (!solver || frame.width !== w || frame.height !== h) {
      frame.width = w;
      frame.height = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      solver = new window.POS.Posit(1, h * camera.projectionMatrix.elements[5] / 2);
    }
    // A deteção usa exatamente o mesmo recorte central que o vídeo no ecrã.
    const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
    const sw = w / scale, sh = h / scale;
    ctx.drawImage(video, (video.videoWidth - sw) / 2, (video.videoHeight - sh) / 2, sw, sh, 0, 0, w, h);
    const marker = detector.detect(ctx.getImageData(0, 0, w, h)).find(m => m.id === 17);
    if (marker) {
      const corners = marker.corners.map(p => ({ x: p.x - w / 2, y: h / 2 - p.y }));
      const pose = solver.pose(corners);
      const r = pose.bestRotation, t = pose.bestTranslation;
      if (pose.bestError >= 0 && t[2] > 0 && r.flat().every(Number.isFinite)) {
        // POSIT olha para +Z. Three.js olha para -Z e o prato usa Y para cima.
        matrix.set(r[0][0], -r[0][2], -r[0][1], t[0],
                   r[1][0], -r[1][2], -r[1][1], t[1],
                  -r[2][0],  r[2][2],  r[2][1], -t[2], 0, 0, 0, 1);
        matrix.decompose(anchor.position, anchor.quaternion, anchor.scale);
        anchor.scale.setScalar(1.35 / size());
        if (!anchor.visible) report("Toca num ingrediente para ver os detalhes. Toca novamente para o repor.");
        anchor.visible = true;
        lastSeen = now;
      }
    }
    if (anchor.visible && now - lastSeen > 350) {
      anchor.visible = false;
      report("Volta a apontar a câmara aos quatro cantos do marcador.");
    }
  }

  return { start, stop, update, camera, get active() { return active; },
    dispose() { disposed = true; stop(); } };
}