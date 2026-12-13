import { createBubble } from "./IngredientBubble.js";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createMarkerAR } from "./MarkerAR.js";

import { setupSwaps, partName, disposeModel } from "./IngredientSwaps.js";

export function showDish3D(container, modelPath, onIngredientsLoaded, report, onCameraReady, context) {
  container.replaceChildren();
  const scene = new THREE.Scene();
  const anchor = new THREE.Group();
  const food = new THREE.Group();
  anchor.add(food);
  scene.add(anchor);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  const canvas = renderer.domElement;
  container.append(canvas);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2));
  const light = new THREE.DirectionalLight(0xffffff, 3);
  light.position.set(5, 8, 5);
  scene.add(light);

  let dimension = 1, halfHeight = 0, closed = false;
  let disposeSwaps;
  const hits = new Map();
  const tracker = createMarkerAR(container, anchor, () => dimension, report);
  const toolbar = document.createElement("div");
  toolbar.className = "table-ar-tools";
  const marker = document.createElement("a");
  marker.href = "/marcador-mesa.svg";
  marker.target = "_blank";
  marker.rel = "noopener";
  marker.textContent = "Abrir marcador";
  const button = document.createElement("button");
  button.type = "button";
  button.disabled = true;
  button.textContent = "Explorar na mesa";
  toolbar.append(marker, button);
  container.append(toolbar);
  const bubble = createBubble(container, context);

  button.onclick = async () => {
    button.disabled = true;
    try {
      await tracker.start();
      if (closed) return;
      controls.enabled = false;
      food.position.y = halfHeight;
      onCameraReady();
    } catch (error) {
      if (closed) return;
      tracker.stop();
      report(error.name === "NotAllowedError" ? "Autoriza a câmara nas definições do navegador e tenta novamente." :
        (error.name === "Error" ? error.message : "Não foi possível abrir a câmara. Podes continuar a explorar em 3D."));
    } finally { button.disabled = false; }
  };

  new GLTFLoader().load(modelPath, ({ scene: model }) => {
    if (closed) { disposeModel(model); return; }
    // As oito entradas foram exportadas em Z-up (entries_manifest.json).
    if (/\/DISH00[1-8](?:_|\.)/i.test(modelPath)) model.rotateX(-Math.PI / 2);
    food.add(model);
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    dimension = Math.max(size.x, size.y, size.z, 0.01);
    halfHeight = size.y / 2;
    model.position.sub(bounds.getCenter(new THREE.Vector3()));
    model.updateMatrixWorld(true);
    camera.position.set(1, 0.95, 1).normalize().multiplyScalar(dimension * 2.2);
    controls.update();
    const groups = new Map();
    const dishId = modelPath.match(/DISH\d+/)?.[0];
    const grilledPart = {
      DISH025: "Bife da vazia", DISH036: "Dourada assada", DISH038: "Lombo de atum"
    }[dishId];
    model.traverse(mesh => {
      if (!mesh.isMesh) return;
      const part = partName(mesh);
      const name = part === "Marca de grelha" && grilledPart ? grilledPart : part;
      if (/prato|rebordo|marca de grelha|^ta[çc]a\b|^t[áa]bua\b|^recipiente\b|^base da cataplana$/i.test(name)) return;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(mesh);
    });
    const ingredients = [...groups].map(([name, meshes], index) => {
      const layer = new THREE.Group();
      food.add(layer);
      meshes.forEach(mesh => layer.attach(mesh));
      const angle = 2 * Math.PI * index / groups.size;
      const offset = new THREE.Vector3(Math.cos(angle) * 0.46, 0.24 + 0.08 * (index % 2), Math.sin(angle) * 0.46);
      const ingredient = {
        name, meshes, layer, offset, amount: 0,
        bounds: new THREE.Box3().setFromObject(layer),
        setExplode(amount) {
          this.amount = amount;
          layer.position.copy(offset).multiplyScalar(amount * dimension);
        },
        toggle() {
          this.setExplode(this.amount > 0 ? 0 : 1);
          report(this.amount ? name + " separado." : name + " na posição original.");
        }
      };
      meshes.forEach(mesh => hits.set(mesh, ingredient));
      return ingredient;
    });
    button.disabled = false;
    disposeSwaps = setupSwaps({
      originals: ingredients, dishId,
      dimension, food, hits, report,
      refresh(active) {
        bubble.close();
        for (const item of active) item.inspect = () => bubble.inspect(item);
        onIngredientsLoaded(active);
      }
    });
  }, undefined, () => {
    if (!closed) report("Não foi possível carregar o modelo 3D deste prato.");
  });

  const ray = new THREE.Raycaster();
  let touch = null;
  canvas.addEventListener("pointerdown", e => {
    touch = e.isPrimary ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  });
  canvas.addEventListener("pointercancel", () => { touch = null; });
  canvas.addEventListener("pointermove", e => {
    if (touch && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 8) touch = null;
  });
  canvas.addEventListener("pointerup", e => {
    if (!touch || touch.id !== e.pointerId || !anchor.visible) return;
    touch = null;
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(2 * (e.clientX - rect.left) / rect.width - 1,
      1 - 2 * (e.clientY - rect.top) / rect.height), tracker.active ? tracker.camera : camera);
    const hit = ray.intersectObject(food, true).find(({ object }) => hits.get(object)?.layer.visible !== false);
    bubble.inspect(hits.get(hit?.object), hit);
  });

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  renderer.setAnimationLoop(now => {
    if (tracker.active) tracker.update(now);
    else controls.update();
    const view = tracker.active ? tracker.camera : camera;
    renderer.render(scene, view);
    bubble.update(view, anchor.visible, tracker.active);
  });
  return () => {
    closed = true;
    renderer.setAnimationLoop(null);
    disposeSwaps?.();
    tracker.dispose();
    observer.disconnect();
    controls.dispose();
    disposeModel(food);
    renderer.dispose();
    canvas.remove();
    toolbar.remove();
  };
}