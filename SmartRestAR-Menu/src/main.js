import "./style.css";
import { loadMenuDataset } from "./services/datasetService.js";
import { showDish3D } from "./components/Dish3DViewer.js";

let dishes = [];
let selectedCategory = "Todos";
let selectedDish = null;
let closeDishViewer = null;
let currentIngredients = [];

const dishGrid = document.querySelector("#dish-grid");
const categoryContainer = document.querySelector("#categories");
const searchInput = document.querySelector("#search-input");
const dishCount = document.querySelector("#dish-count");
const emptyState = document.querySelector("#empty-state");

const modal = document.querySelector("#dish-modal");
const modalImage = document.querySelector("#modal-image");
const viewer = document.querySelector("#modal-viewer");
const modalCategory = document.querySelector("#modal-category");
const modalTitle = document.querySelector("#modal-title");
const modalDescription = document.querySelector("#modal-description");
const modalPrice = document.querySelector("#modal-price");
const view3DButton = document.querySelector("#view-3d-button");
const arDeviceInfo = document.querySelector("#ar-device-info");
const ingredientControls = document.querySelector("#ingredient-controls");
const ingredientListElement = document.querySelector("#ingredient-list");
const ingredientCount = document.querySelector("#ingredient-count");
const explodeSlider = document.querySelector("#ingredient-explode");
const resetIngredientsButton = document.querySelector("#ingredients-reset");

const formatPrice = (price) =>
  new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
  }).format(Number(price) || 0);

// Obter o caminho do modelo 3D associado ao prato
function getDishModelPath(dish) {
  const datasetPath =
    dish.model_3d_path ||
    dish.model3d ||
    dish.modelPath;

  if (datasetPath) {
    return datasetPath.startsWith("/")
      ? datasetPath
      : `/${datasetPath}`;
  }

  // Alternativa baseada no ID do prato
  return `/models/dishes/${dish.id}.glb`;
}

// Identificar o tipo de dispositivo
function getDeviceType() {
  const userAgent = navigator.userAgent || "";

  const isApple =
    /iPhone|iPad|iPod/i.test(userAgent) ||
    (
      navigator.platform === "MacIntel" &&
      navigator.maxTouchPoints > 1
    );

  if (isApple) return "apple";

  if (/Android/i.test(userAgent)) return "android";

  return "desktop";
}

// Criar categorias automaticamente
function renderCategories() {
  const categories = [
    "Todos",
    ...new Set(dishes.map((dish) => dish.category)),
  ];

  categoryContainer.innerHTML = "";

  categories.forEach((category, index) => {
    const button = document.createElement("button");

    button.className = `category-button ${index === 0 ? "active" : ""}`;
    button.dataset.category = category;
    button.textContent = category;

    categoryContainer.appendChild(button);
  });
}

// Apresentar os pratos
function renderDishes() {
  const searchTerm = searchInput.value.trim().toLowerCase();

  const filteredDishes = dishes.filter((dish) => {
    const matchesCategory =
      selectedCategory === "Todos" ||
      dish.category === selectedCategory;

    const searchableText = [
      dish.name,
      dish.description,
      dish.category,
      ...(dish.ingredients || []).map((ingredient) => ingredient.name),
    ]
      .join(" ")
      .toLowerCase();

    return matchesCategory && searchableText.includes(searchTerm);
  });

  dishCount.textContent = filteredDishes.length;
  dishGrid.innerHTML = "";

  emptyState.classList.toggle("hidden", filteredDishes.length !== 0);

  filteredDishes.forEach((dish) => {
    const card = document.createElement("article");
    card.className = "dish-card";

    card.innerHTML = `
      <div class="dish-image">
        <img
          src="${dish.image}"
          alt="${dish.name}"
          loading="lazy"
        />

        <span class="dish-category">${dish.category}</span>

        <span class="dish-3d-label">
          <span>✧</span> Experiência 3D
        </span>
      </div>

      <div class="dish-details">
        <div class="dish-title-row">
          <h3>${dish.name}</h3>
          <span class="dish-price">${formatPrice(dish.price)}</span>
        </div>

        <p>${dish.description}</p>

        <button
          class="dish-action"
          type="button"
          data-id="${dish.id}"
        >
          Descobrir prato <span>↗</span>
        </button>
      </div>
    `;

    const image = card.querySelector("img");

    image.addEventListener("error", () => {
      image.style.display = "none";
      card.querySelector(".dish-image").classList.add("no-image");
    });

    dishGrid.appendChild(card);
  });
}

// Selecionar categoria
categoryContainer.addEventListener("click", (event) => {
  const button = event.target.closest("[data-category]");

  if (!button) return;

  selectedCategory = button.dataset.category;

  categoryContainer.querySelectorAll(".category-button").forEach((item) => {
    item.classList.toggle("active", item === button);
  });

  renderDishes();
});

// Pesquisa
searchInput.addEventListener("input", renderDishes);

// Limpar o visualizador 3D/AR
function clearDishViewer() {
  if (closeDishViewer) {
    closeDishViewer();
    closeDishViewer = null;
  }

  viewer.replaceChildren();
  viewer.classList.add("hidden");
  ingredientControls?.classList.add("hidden");
  currentIngredients = [];
  if (ingredientListElement) ingredientListElement.innerHTML = "";

  modalImage.classList.remove("hidden");
  modalImage.style.display = "block";

  if (arDeviceInfo) {
    arDeviceInfo.textContent = "";
  }
}

// Criar controlos para mostrar/ocultar cada objeto do GLB no computador.
function renderIngredientControls() {
  if (!ingredientListElement || !ingredientCount) return;

  ingredientListElement.innerHTML = "";

  ingredientCount.textContent =
    `${currentIngredients.length} ingredientes`;

  if (!currentIngredients.length) {
    ingredientListElement.innerHTML =
      "<p>Não foram encontrados ingredientes independentes.</p>";
    return;
  }

  currentIngredients.forEach((ingredient) => {
    const item = document.createElement("div");
    item.className = "ingredient-item";

    const name = document.createElement("span");
    name.textContent = ingredient.name;

    const count = document.createElement("small");
    count.textContent = `${ingredient.meshes.length} objetos`;

    item.append(name, count);
    ingredientListElement.appendChild(item);
  });
}

// Separar todos os ingredientes em simultâneo.
explodeSlider?.addEventListener("input", () => {
  const amount = Number(explodeSlider.value) / 100;

  currentIngredients.forEach((ingredient) => {
    ingredient.setExplode(amount);
  });
});

// Repor a posição original.
resetIngredientsButton?.addEventListener("click", () => {
  if (explodeSlider) {
    explodeSlider.value = 0;
  }

  currentIngredients.forEach((ingredient) => {
    ingredient.setExplode(0);
  });
});

document.querySelector("#ingredients-show-all")?.addEventListener("click", () => {
  currentIngredients.forEach((ingredient) => ingredient.setVisible(true));
  renderIngredientControls();
});

document.querySelector("#ingredients-hide-all")?.addEventListener("click", () => {
  currentIngredients.forEach((ingredient) => ingredient.setVisible(false));
  renderIngredientControls();
});

// Criar o visualizador model-viewer
async function showDishModel(dish) {
  const modelPath = getDishModelPath(dish);

  // No computador usamos Three.js para permitir testar a visibilidade
  // de cada ingrediente do GLB. Em telemóveis mantemos o model-viewer/AR.
  if (getDeviceType() === "desktop") {
    if (arDeviceInfo) {
      arDeviceInfo.textContent =
        "Modo de visualização 3D: arrasta o controlo para separar os ingredientes.";
    }

    ingredientControls?.classList.remove("hidden");
    if (ingredientListElement) {
      ingredientListElement.innerHTML = "<p>A identificar objetos do modelo...</p>";
    }

    closeDishViewer = showDish3D(viewer, modelPath, (ingredients) => {
      currentIngredients = ingredients;
      renderIngredientControls();
    });

    viewer.classList.remove("hidden");
    modalImage.classList.add("hidden");
    return;
  }

  await customElements.whenDefined("model-viewer");

  console.log("Prato selecionado:", dish.id);
  console.log("Modelo 3D:", modelPath);

  const modelViewer = document.createElement("model-viewer");

  modelViewer.setAttribute("src", modelPath);
  modelViewer.setAttribute("alt", `Modelo 3D de ${dish.name}`);

  modelViewer.setAttribute("camera-controls", "");
  modelViewer.setAttribute("auto-rotate", "");
  modelViewer.setAttribute("shadow-intensity", "1");
  modelViewer.setAttribute("exposure", "1");

  modelViewer.setAttribute("ar", "");
  modelViewer.setAttribute(
    "ar-modes",
    "scene-viewer webxr quick-look"
  );

  modelViewer.setAttribute("ar-placement", "table");
  modelViewer.setAttribute("ar-scale", "fixed");

  modelViewer.setAttribute("loading", "eager");
  modelViewer.setAttribute("reveal", "auto");

  // Botão que inicia a experiência de realidade aumentada
  const arButton = document.createElement("button");

  arButton.setAttribute("slot", "ar-button");
  arButton.setAttribute("type", "button");
  arButton.className = "ar-button";
  arButton.textContent = "✧ Ver em realidade aumentada";

  modelViewer.appendChild(arButton);

  // Informação sobre o dispositivo
  const device = getDeviceType();

  if (arDeviceInfo) {
    if (device === "apple") {
      arDeviceInfo.textContent =
        "No iPhone ou iPad, a experiência utiliza o AR Quick Look.";
    } else if (device === "android") {
      arDeviceInfo.textContent =
        "No Android, a experiência utiliza o Scene Viewer ou WebXR, conforme a compatibilidade.";
    } else {
      arDeviceInfo.textContent =
        "Podes explorar o modelo em 3D. A realidade aumentada requer um dispositivo compatível.";
    }
  }

  // Apresentar erros de carregamento
  modelViewer.addEventListener("error", () => {
    console.error("Não foi possível carregar o modelo:", modelPath);

    if (arDeviceInfo) {
      arDeviceInfo.textContent =
        "Não foi possível carregar o modelo 3D. Verifica se o ficheiro GLB existe.";
    }
  });

  // Estado da experiência AR
  modelViewer.addEventListener("ar-status", (event) => {
    if (!arDeviceInfo) return;

    if (event.detail.status === "session-started") {
      arDeviceInfo.textContent = "Experiência de realidade aumentada iniciada.";
    }

    if (event.detail.status === "not-presenting") {
      arDeviceInfo.textContent = "Experiência de realidade aumentada terminada.";
    }

    if (event.detail.status === "failed") {
      arDeviceInfo.textContent =
        "Não foi possível iniciar a realidade aumentada neste dispositivo.";
    }
  });

  viewer.replaceChildren(modelViewer);

  // Esperar que o modelo seja carregado
  viewer.classList.remove("hidden");
  modalImage.classList.add("hidden");

  closeDishViewer = () => {
    modelViewer.removeAttribute("src");
    modelViewer.remove();
  };
}

// Abrir detalhes do prato
dishGrid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-id]");

  if (!button) return;

  const dish = dishes.find(
    (item) => String(item.id) === button.dataset.id
  );

  if (!dish) return;

  selectedDish = dish;

  clearDishViewer();

  modalImage.src = dish.image;
  modalImage.alt = dish.name;

  modalImage.onerror = () => {
    modalImage.style.display = "none";
  };

  modalCategory.textContent = dish.category;
  modalTitle.textContent = dish.name;

  const ingredientList = (dish.ingredients || [])
    .map((ingredient) =>
      `${ingredient.name} (${ingredient.quantity} ${ingredient.unit})`
    )
    .join(", ");

  const allergenList = dish.allergens?.length
    ? dish.allergens.join(", ")
    : "Não indicados no dataset";

  modalDescription.textContent =
    `${dish.description} ` +
    `Ingredientes: ${ingredientList || "Não indicados"}. ` +
    `Alergénios estimados: ${allergenList}. ` +
    `Valor energético estimado: ${dish.calories ?? "Não indicado"} kcal.`;

  modalPrice.textContent = formatPrice(dish.price);

  view3DButton.textContent = "Ver em 3D";
  view3DButton.disabled = false;

  modal.classList.remove("hidden");
  document.body.classList.add("modal-open");
});

// Alternar entre fotografia e modelo 3D
view3DButton.addEventListener("click", async () => {
  if (!selectedDish) return;

  // Se o modelo estiver aberto, voltar à fotografia
  if (!viewer.classList.contains("hidden")) {
    clearDishViewer();
    view3DButton.textContent = "Ver em 3D";
    return;
  }

  modalImage.classList.add("hidden");
  viewer.classList.remove("hidden");

  view3DButton.disabled = true;
  view3DButton.textContent = "A carregar modelo...";

  try {
    await showDishModel(selectedDish);
    view3DButton.textContent = "Ver fotografia";
  } catch (error) {
    console.error("Erro ao iniciar o model-viewer:", error);

    clearDishViewer();

    if (arDeviceInfo) {
      arDeviceInfo.textContent =
        "Não foi possível iniciar o visualizador 3D.";
    }

    view3DButton.textContent = "Ver em 3D";
  } finally {
    view3DButton.disabled = false;
  }
});

// Fechar modal
function closeModal() {
  modal.classList.add("hidden");
  document.body.classList.remove("modal-open");

  clearDishViewer();

  selectedDish = null;
}

document.querySelector("#modal-close").addEventListener("click", closeModal);

document.querySelector("#modal-backdrop").addEventListener("click", closeModal);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeModal();
});

// Inicializar menu
async function initializeMenu() {
  try {
    dishGrid.innerHTML =
      "<p class='loading-message'>A carregar o menu...</p>";

    dishes = await loadMenuDataset();

    renderCategories();
    renderDishes();

    console.log("Dataset SmartRest-AR carregado!");
    console.log("Total de pratos:", dishes.length);
    console.table(dishes);

  } catch (error) {
    dishGrid.innerHTML = `
      <p class="loading-message">
        Não foi possível carregar o menu.
        Verifica os ficheiros CSV.
      </p>
    `;

    console.error("Erro ao carregar o menu:", error);
  }
}

initializeMenu();