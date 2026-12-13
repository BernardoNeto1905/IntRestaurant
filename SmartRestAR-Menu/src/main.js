import "./style.css";
import { loadMenuDataset } from "./services/datasetService.js";
import { showDish3D } from "./components/Dish3DViewer.js";

// Consola no ecrã para depurar no telemóvel: abre o site com ?debug=true
if (new URLSearchParams(window.location.search).get("debug") === "true") {
  const eruda = document.createElement("script");
  eruda.src = "https://cdn.jsdelivr.net/npm/eruda@3.4.1/eruda.min.js";
  eruda.onload = () => window.eruda.init();
  document.head.appendChild(eruda);
}

let dishes = [];
let catalog;
let selectedCategory = "Todos";
let selectedDish = null;
let closeDishViewer = null;
let currentIngredients = [];

const dishGrid = document.querySelector("#dish-grid");
const categoryContainer = document.querySelector("#categories");
const searchInput = document.querySelector("#search-input");
const dishCount = document.querySelector("#dish-count");
const emptyState = document.querySelector("#empty-state");
const params = new URLSearchParams(window.location.search);

const forceARViewer = params.get("ar") === "true";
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
const entryModels = {
  DISH001: "DISH001_bruschetta_de_tomate_e_manjericao",
  DISH003: "DISH003_camarao_ao_alho",
  DISH007: "DISH007_pimentos_padron",
  DISH008: "DISH008_tabua_de_queijos",
};

function getDishModelPath(dish) {
  if (entryModels[dish.id]) return `/models/dishes/${entryModels[dish.id]}.glb`;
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
    const item = document.createElement("button");
    item.type = "button";
    item.className = "ingredient-item";
    item.textContent = ingredient.name;
    item.addEventListener("click", () => {
      if (ingredientsButton.getAttribute("aria-expanded") === "true") ingredientsButton.click();
      ingredient.inspect();
      if (!modal.classList.contains("table-view")) viewer.scrollIntoView({ block: "nearest" });
    });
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

async function showDishModel(dish) {
  const modelPath = getDishModelPath(dish);
  if (!forceARViewer) {
    const report = message => { arDeviceInfo.textContent = message; };
    report("Para explorar em AR, imprime o marcador, coloca-o na mesa e toca em «Explorar na mesa».");
    ingredientControls?.classList.remove("hidden");
    explodeSlider.value = 0;
    ingredientListElement.textContent = "A identificar ingredientes…";
    closeDishViewer = showDish3D(viewer, modelPath, ingredients => {
      currentIngredients = ingredients;
      renderIngredientControls();
    }, report, enterTableView, { dish, dishes, catalog });
    return;
  }

  // Esperar que o componente model-viewer esteja disponível.
  await customElements.whenDefined("model-viewer");

  console.log("Prato selecionado:", dish.id);
  console.log("Modelo 3D:", modelPath);
  console.log("Contexto seguro:", window.isSecureContext);
  console.log("WebXR disponível:", Boolean(navigator.xr));

  const device = getDeviceType();
  const isApple = device === "apple";

  const modelViewer = document.createElement("model-viewer");

  modelViewer.setAttribute("alt", `Modelo 3D de ${dish.name}`);
  modelViewer.setAttribute("camera-controls", "");
  modelViewer.setAttribute("auto-rotate", "");
  modelViewer.setAttribute("shadow-intensity", "1");
  modelViewer.setAttribute("exposure", "1");

  // iPhone/iPad: o Safari NÃO suporta WebXR, por isso usa-se o AR Quick Look
  // (o model-viewer converte o GLB para USDZ automaticamente).
  // Android: Scene Viewer ou WebXR. Outros: WebXR.
  modelViewer.setAttribute("ar", "");
  modelViewer.setAttribute(
    "ar-modes",
    isApple ? "quick-look" : device === "android" ? "scene-viewer webxr" : "webxr"
  );
  modelViewer.setAttribute("ar-placement", "table");
  modelViewer.setAttribute("ar-scale", "fixed");

  modelViewer.setAttribute("loading", "eager");
  modelViewer.setAttribute("reveal", "auto");

  // Botão independente do botão interno do model-viewer.
  const arButton = document.createElement("button");

  arButton.type = "button";
  arButton.className = "ar-button";
  arButton.textContent = "✧ Ver em realidade aumentada";
  arButton.disabled = true;

  let modelLoaded = false;
  let xrSupported = false;
  let xrCheckFinished = false;

  // Quando o modelo terminar de carregar.
  modelViewer.addEventListener("load", async () => {
    modelLoaded = true;
    arButton.disabled = false;

    console.log("Modelo 3D carregado.");
    console.log("Dispositivo:", device, "| UA:", navigator.userAgent);
    console.log("HTTPS/seguro:", window.isSecureContext, "| protocolo:", location.protocol);
    console.log("canActivateAR:", modelViewer.canActivateAR);
    console.log("ar-modes:", modelViewer.getAttribute("ar-modes"));

    if (isApple) {
      if (arDeviceInfo) {
        arDeviceInfo.textContent =
          "Toca em \"Ver em realidade aumentada\" para abrir o AR Quick Look (usa o Safari).";
      }
      return;
    }

    if (!window.isSecureContext) {
      if (arDeviceInfo) {
        arDeviceInfo.textContent =
          "WebXR necessita de uma ligação HTTPS.";
      }
      return;
    }

    if (!navigator.xr) {
      if (arDeviceInfo) {
        arDeviceInfo.textContent =
          "O XR Browser não disponibilizou a API WebXR nesta página.";
      }
      return;
    }

    try {
      xrSupported =
        await navigator.xr.isSessionSupported("immersive-ar");

      xrCheckFinished = true;

      if (arDeviceInfo) {
        arDeviceInfo.textContent = xrSupported
          ? "WebXR disponível. Podes iniciar a realidade aumentada."
          : "Este navegador não disponibiliza sessões WebXR de realidade aumentada.";
      }

      console.log("Suporte immersive-ar:", xrSupported);

    } catch (error) {
      xrCheckFinished = true;

      console.error("Erro ao verificar WebXR:", error);

      if (arDeviceInfo) {
        arDeviceInfo.textContent =
          "Não foi possível verificar a compatibilidade WebXR.";
      }
    }
  });

  // Erros ao carregar o GLB.
  modelViewer.addEventListener("error", (event) => {
    console.error("Erro ao carregar o modelo:", event);
    console.error("Caminho do modelo:", modelPath);

    if (arDeviceInfo) {
      arDeviceInfo.textContent =
        "Não foi possível carregar o modelo 3D. Verifica o caminho do ficheiro GLB.";
    }
  });

  // Acompanhar o estado da experiência AR.
  modelViewer.addEventListener("ar-status", (event) => {
    console.log("Estado AR:", event.detail.status);

    if (!arDeviceInfo) return;

    if (event.detail.status === "session-started") {
      arDeviceInfo.textContent =
        "Experiência de realidade aumentada iniciada.";
    }

    if (event.detail.status === "object-placed") {
      arDeviceInfo.textContent =
        "Prato colocado no espaço.";
    }

    if (event.detail.status === "not-presenting") {
      arDeviceInfo.textContent =
        "Experiência de realidade aumentada terminada.";
    }

    if (event.detail.status === "failed") {
      arDeviceInfo.textContent =
        "Não foi possível iniciar a experiência WebXR.";
    }
  });

  // Iniciar AR diretamente através do clique do utilizador.
  arButton.addEventListener("click", async () => {
    console.log("Botão AR clicado. modelLoaded:", modelLoaded);

    if (!modelLoaded) {
      if (arDeviceInfo) {
        arDeviceInfo.textContent =
          "Aguarda que o modelo termine de carregar.";
      }
      return;
    }

    if (isApple) {
      console.log("Clique AR (Apple). canActivateAR:", modelViewer.canActivateAR);

      if (arDeviceInfo) {
        arDeviceInfo.textContent = "A preparar o AR Quick Look... (pode demorar uns segundos)";
      }

      try {
        await modelViewer.activateAR();
        console.log("activateAR() terminou sem erro.");
      } catch (error) {
        console.error("Erro ao abrir o Quick Look:", error);
        if (arDeviceInfo) {
          arDeviceInfo.textContent =
            "Erro Quick Look: " + (error?.message || error);
        }
      }
      return;
    }

    if (!window.isSecureContext) {
      if (arDeviceInfo) {
        arDeviceInfo.textContent =
          "É necessária uma ligação HTTPS para utilizar WebXR.";
      }
      return;
    }

    if (!navigator.xr) {
      if (arDeviceInfo) {
        arDeviceInfo.textContent =
          "A API WebXR não está disponível. Confirma que estás a utilizar o XR Browser.";
      }
      return;
    }

    if (xrCheckFinished && !xrSupported) {
      if (arDeviceInfo) {
        arDeviceInfo.textContent =
          "O XR Browser não confirmou suporte para immersive-ar.";
      }
      return;
    }

    try {
      if (arDeviceInfo) {
        arDeviceInfo.textContent =
          "A iniciar a experiência de realidade aumentada...";
      }

      // Tem de ser chamado diretamente no evento de clique.
      await modelViewer.activateAR();

    } catch (error) {
      console.error("Erro ao iniciar WebXR:", error);

      if (arDeviceInfo) {
        arDeviceInfo.textContent =
          "Erro ao iniciar WebXR. Consulta a consola para mais informações.";
      }
    }
  });

  // Colocar o visualizador e o botão lado a lado no contentor.
  viewer.replaceChildren(modelViewer, arButton);

  viewer.classList.remove("hidden");
  modalImage.classList.add("hidden");

  if (arDeviceInfo) {
    arDeviceInfo.textContent =
      "A carregar o modelo 3D para a experiência WebXR...";
  }

  // Carregar o GLB depois de configurar os eventos.
  modelViewer.setAttribute("src", modelPath);

  closeDishViewer = () => {
    modelViewer.removeAttribute("src");
    modelViewer.remove();
    arButton.remove();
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

const closeButton = document.querySelector("#modal-close");
const ingredientsButton = document.querySelector("#ar-ingredients");

ingredientsButton.addEventListener("click", () => {
  const expanded = ingredientsButton.getAttribute("aria-expanded") !== "true";
  ingredientsButton.setAttribute("aria-expanded", String(expanded));
  ingredientsButton.textContent = expanded ? "Ocultar ingredientes" : "Ingredientes";
});

function enterTableView() {
  modal.classList.add("table-view");
  modal.querySelector(".modal-content").scrollTop = 0;
  closeButton.textContent = "← Voltar ao menu";
  closeButton.setAttribute("aria-label", "Voltar ao menu");
  closeButton.focus({ preventScroll: true });
  history.pushState({ tableView: true }, "");
}

window.addEventListener("popstate", () => {
  if (modal.classList.contains("table-view")) closeModal();
});

function closeModal() {
  if (modal.classList.contains("table-view")) {
    modal.classList.remove("table-view");
    closeButton.textContent = "×";
    closeButton.setAttribute("aria-label", "Fechar");
    ingredientsButton.setAttribute("aria-expanded", "false");
    ingredientsButton.textContent = "Ingredientes";
    if (history.state?.tableView) history.back();
  }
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

    ({ menu: dishes, catalog } = await loadMenuDataset());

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