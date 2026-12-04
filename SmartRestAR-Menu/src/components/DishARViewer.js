
function detectDevice() {
  const ua = navigator.userAgent;

  const isApple =
    /iPhone|iPad|iPod/i.test(ua) ||
    (
      navigator.platform === "MacIntel" &&
      navigator.maxTouchPoints > 1
    );

  if (isApple) return "Apple";

  if (/Android/i.test(ua)) return "Android";

  return "Other";
}

export async function showDishAR(container, dish, deviceInfo) {
  await customElements.whenDefined("model-viewer");

  const device = detectDevice();

  const viewer = document.createElement("model-viewer");

  viewer.setAttribute("src", dish.model3D);
  viewer.setAttribute("alt", `Modelo 3D de ${dish.name}`);

  viewer.setAttribute("camera-controls", "");
  viewer.setAttribute("auto-rotate", "");
  viewer.setAttribute("shadow-intensity", "1");
  viewer.setAttribute("exposure", "1");

  viewer.setAttribute("ar-placement", "floor");
  viewer.setAttribute("ar-scale", "fixed");

  viewer.style.width = "100%";
  viewer.style.height = "100%";
  viewer.style.minHeight = "330px";

  if (device === "Apple") {
    viewer.setAttribute("ar", "");
    viewer.setAttribute("ar-modes", "quick-look");

    viewer.setAttribute("ios-src", dish.modelUSDZ);

    deviceInfo.textContent =
      "Dispositivo Apple detetado. Utiliza o AR Quick Look para visualizar o prato no teu espaço.";

  } else if (device === "Android") {
    viewer.setAttribute("ar", "");
    viewer.setAttribute("ar-modes", "scene-viewer webxr");

    deviceInfo.textContent =
      "Dispositivo Android detetado. Utiliza o Google Scene Viewer ou WebXR para visualizar o prato no teu espaço.";

  } else {
    deviceInfo.textContent =
      "Estás a utilizar um computador. Podes explorar o modelo em 3D, mas a realidade aumentada requer um dispositivo móvel compatível.";
  }

  if (device !== "Other") {
    const arButton = document.createElement("button");

    arButton.slot = "ar-button";
    arButton.className = "ar-button";
    arButton.textContent = "Ver na minha mesa";

    viewer.appendChild(arButton);
  }

  viewer.addEventListener("error", () => {
    deviceInfo.textContent =
      "Não foi possível carregar o modelo 3D. Verifica se o ficheiro existe.";
  });

  viewer.addEventListener("load", () => {
    if (device !== "Other" && !viewer.canActivateAR) {
      deviceInfo.textContent =
        "O modelo foi carregado, mas este dispositivo ou navegador não disponibiliza AR.";
    }
  });

  container.replaceChildren(viewer);
}

export function getDeviceType() {
  return detectDevice();
}
