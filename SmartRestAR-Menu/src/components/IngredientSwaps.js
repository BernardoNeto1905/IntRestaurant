import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import sources from "./ingredientSources.json";

const sides = {
  "Batatas fritas": [73], "Arroz de legumes": [74], "Legumes salteados": [75],
  "Puré de batata": [76], "Salada simples": [77], "Batata-doce assada": [78],
  "Milho grelhado": [79], "Pão de alho": [80]
};

export function partName(mesh) {
  return (mesh.userData.name || mesh.name || "Ingrediente")
    .replace(/^DISH\d+[_ ]/i, "").replace(/(?:[. _-]\d+)+$/, "").replaceAll("_", " ").trim();
}

export function disposeModel(root) {
  root.traverse(object => {
    object.geometry?.dispose();
    if (!object.material) return;
    for (const material of [].concat(object.material)) {
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose();
    }
  });
}

// O modelo DISH073 usa pedaços redondos. Para a troca, representar os palitos individualmente.
function makeFries() {
  const portion = new THREE.Group();
  const geometry = new RoundedBoxGeometry(1, 0.095, 0.105, 2, 0.018);
  const materials = [0xf6bd45, 0xe9a530, 0xffce62].map(color =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.8 })
  );
  for (let i = 0; i < 18; i++) {
    const row = Math.floor(i / 6);
    const fry = new THREE.Mesh(geometry, materials[i % 3]);
    fry.scale.x = 0.78 + 0.19 * Math.cos(i * 3);
    fry.position.set(0.13 * Math.sin(i * 5), row * 0.105, (i % 6 - 2.5) * 0.115);
    fry.rotation.set(0.08 * Math.sin(i), (row - 1) * 0.56 + 0.1 * Math.cos(i), 0.04 * Math.sin(i));
    portion.add(fry);
  }
  return portion;
}

export async function loadPortion(name) {
  if (name === "Batatas fritas") return makeFries();
  const [id, part] = sides[name] || sources[name];
  const path = "/models/dishes/DISH" + String(id).padStart(3, "0") + ".glb";
  const { scene } = await new GLTFLoader().loadAsync(path);
  if (id <= 8) scene.rotateX(-Math.PI / 2);
  scene.updateMatrixWorld(true);
  const portion = new THREE.Group();
  const meshes = [];
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const key = partName(mesh);
    if (part ? key === part : !/prato|rebordo/i.test(key)) meshes.push(mesh);
  });
  for (const mesh of meshes) portion.attach(mesh);
  disposeModel(scene);
  if (!meshes.length) throw new Error("Ingrediente sem modelo");
  return portion;
}

function positionPortion(portion, originals, dimension, dishId) {
  const target = new THREE.Box3();
  for (const item of originals) target.union(item.bounds);
  const center = target.getCenter(new THREE.Vector3());
  const size = target.getSize(new THREE.Vector3());
  const box = new THREE.Box3().setFromObject(portion);
  const extent = box.getSize(new THREE.Vector3());
  const origin = box.getCenter(new THREE.Vector3());
  let width = THREE.MathUtils.clamp(Math.max(size.x, size.z), dimension * 0.13, dimension * 0.8);
  // A salada do bife está parcialmente por baixo da carne no GLB original.
  if (dishId === "DISH025" && originals.some(item => item.name === "Folha de alface")) {
    center.set(-0.45, center.y, 1.24);
    width = 1.18;
  }
  if (dishId === "DISH038" && originals.some(item => item.name === "Alface")) {
    center.set(1.05, center.y, -0.65);
    width = 1.1;
  }
  const scale = width / Math.max(extent.x, extent.z, extent.y, 0.001);
  portion.scale.setScalar(scale);
  center.y = target.min.y + extent.y * scale / 2;
  portion.position.copy(center).addScaledVector(origin, -scale);
}

export function setupSwaps({ originals, dishId, dimension, food, hits, refresh, report }) {
  const panel = document.querySelector("#swap-panel");
  const from = panel.querySelector("#swap-from");
  const to = panel.querySelector("#swap-to");
  const apply = panel.querySelector("#swap-apply");
  const reset = panel.querySelector("#swap-reset");
  const summary = panel.querySelector("#swap-summary");
  const changes = new Map();
  let disposed = false;
  let targets = [];
  to.replaceChildren(new Option("Escolhe uma alternativa", ""));
  for (const [label, options] of [["Acompanhamentos", sides], ["Ingredientes", sources]]) {
    const group = document.createElement("optgroup");
    group.label = label;
    for (const name of Object.keys(options).sort((a,b) => a.localeCompare(b, "pt"))) {
      group.append(new Option(name, name));
    }
    to.append(group);
  }

  function render() {
    const active = originals.filter(item => item.layer.visible).concat([...changes.keys()]);
    targets = active.map(item => [item]);
    from.replaceChildren(...active.map((item, index) => new Option(item.name, index)));
    const salad = originals.filter(item => /^(Folha de alface|Fatia de tomate|Alface)$/.test(item.name));
    if (["DISH025", "DISH038"].includes(dishId) && salad.length && salad.every(item => item.layer.visible)) {
      from.prepend(new Option("Salada", targets.length));
      targets.push(salad);
    }
    from.selectedIndex = 0;
    to.value = "";
    reset.hidden = !changes.size;
    summary.textContent = [...changes].map(([item, parts]) =>
      parts.map(part => part.name).join(" + ") + " → " + item.name
    ).join("\n");
    if (changes.size) summary.textContent += "\nPreço, calorias e alergénios referem-se à receita original.";
    refresh(active);
  }

  function removeReplacement(item) {
    for (const mesh of item.meshes) hits.delete(mesh);
    item.layer.removeFromParent();
    disposeModel(item.layer);
    changes.delete(item);
  }

  apply.onclick = async () => {
    const name = to.value;
    const selected = targets[from.value];
    if (!name || !selected) { to.focus(); return; }
    const parts = changes.get(selected[0]) || selected;
    apply.disabled = from.disabled = to.disabled = reset.disabled = true;
    apply.textContent = "A carregar…";
    try {
      const portion = await loadPortion(name);
      if (disposed) { disposeModel(portion); return; }
      positionPortion(portion, parts, dimension, dishId);
      const layer = new THREE.Group();
      layer.add(portion);
      const replacement = {
        name, layer, meshes: portion.children, amount: 0, replacement: true, sideId: sides[name]?.[0],
        setExplode(amount) {
          this.amount = amount;
          layer.position.copy(parts[0].offset).multiplyScalar(amount * dimension);
        },
        toggle() {
          this.setExplode(this.amount ? 0 : 1);
          report(this.amount ? name + " separado." : name + " na posição original.");
        }
      };
      replacement.setExplode(selected[0].amount);
      if (changes.has(selected[0])) removeReplacement(selected[0]);
      for (const item of parts) item.layer.visible = false;
      for (const mesh of replacement.meshes) hits.set(mesh, replacement);
      food.add(layer);
      changes.set(replacement, parts);
      render();
      report("Troca aplicada. " + name + " no prato.");
    } catch (error) {
      if (!disposed) report("Não foi possível carregar " + name + ". Tenta novamente.");
    } finally {
      if (!disposed) {
        apply.disabled = from.disabled = to.disabled = reset.disabled = false;
        apply.textContent = "Trocar ingrediente";
      }
    }
  };
  reset.onclick = () => {
    for (const item of changes.keys()) removeReplacement(item);
    for (const item of originals) {
      item.layer.visible = true;
      item.setExplode(0);
    }
    document.querySelector("#ingredient-explode").value = 0;
    render();
    report("Receita original reposta.");
  };
  panel.hidden = !originals.length;
  apply.disabled = from.disabled = to.disabled = reset.disabled = false;
  apply.textContent = "Trocar ingrediente";
  render();
  return () => {
    disposed = true;
    panel.hidden = true;
    apply.onclick = reset.onclick = null;
  };
}
