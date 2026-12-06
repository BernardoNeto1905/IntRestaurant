import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

/**
 * Visualizador Three.js usado no computador para testar os ingredientes
 * independentes de um GLB. Cada nó de primeiro nível com malhas é tratado
 * como um ingrediente; as suas malhas-filhas são ocultadas em conjunto.
 */
export function showDish3D(container, modelPath, onIngredientsLoaded = () => {}) {
  container.innerHTML = "";

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#10110f");

  const camera = new THREE.PerspectiveCamera(
    45,
    Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
    0.01,
    1000
  );
  camera.position.set(3, 2.5, 3);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setSize(container.clientWidth || 1, container.clientHeight || 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 1.2;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2));
  const light = new THREE.DirectionalLight(0xffffff, 3);
  light.position.set(5, 8, 5);
  scene.add(light);

  const loader = new GLTFLoader();
  let model = null;
  let animationId;

  loader.load(
    modelPath,
    (gltf) => {
      model = gltf.scene;
      scene.add(model);

      const bounds = new THREE.Box3().setFromObject(model);
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      model.position.sub(center);

      const maxDimension = Math.max(size.x, size.y, size.z, 0.1);
      camera.position.set(maxDimension * 2.2, maxDimension * 1.5, maxDimension * 2.2);
      camera.lookAt(0, 0, 0);
      controls.target.set(0, 0, 0);
      controls.update();


      // Agrupar objetos pelo nome do ingrediente.
      // Tomate, Tomate.001 e Tomate.002 passam a pertencer ao mesmo grupo.

      function normalizeIngredientName(name) {
        return (name || "Ingrediente")
          .trim()
          .replace(/\.\d+$/, "")
          .replace(/[_-]\d+$/, "")
          .trim();
      }

      const ingredientGroups = new Map();

      model.updateMatrixWorld(true);

      model.traverse((object) => {
        if (!object.isMesh) return;

        const name = normalizeIngredientName(object.name);

        if (!ingredientGroups.has(name)) {
          ingredientGroups.set(name, []);
        }

        ingredientGroups.get(name).push(object);
      });

      // Criar uma camada independente para cada tipo de ingrediente.
      const entries = Array.from(ingredientGroups.entries())
        .sort(([nameA], [nameB]) => nameA.localeCompare(nameB, "pt"));

      const layerGap = maxDimension * 0.12;

      const ingredients = entries.map(([name, meshes], index) => {
        const layer = new THREE.Group();
        layer.name = name;

        scene.add(layer);

        // Preservar a posição original de cada malha ao movê-la
        // para a respetiva camada.
        meshes.forEach((mesh) => {
          layer.attach(mesh);
        });

        const middle = (entries.length - 1) / 2;

        return {
          name,
          meshes,
          layer,

          setExplode(amount) {
            // amount varia entre 0 (posição original) e 1 (separação máxima).
            layer.position.y =
              (index - middle) * layerGap * amount;
          }
        };
      });

      onIngredientsLoaded(ingredients);

    },
    undefined,
    (error) => {
      console.error("Erro ao carregar modelo 3D:", error);
      container.innerHTML = '<p class="viewer-error">Não foi possível carregar o modelo 3D.</p>';
    }
  );

  function animate() {
    animationId = requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }
  animate();

  const resize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  return () => {
    cancelAnimationFrame(animationId);
    observer.disconnect();
    controls.dispose();
    scene.traverse((object) => {
      object.geometry?.dispose();
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
    renderer.dispose();
    renderer.domElement.remove();
    onIngredientsLoaded([]);
  };
}
