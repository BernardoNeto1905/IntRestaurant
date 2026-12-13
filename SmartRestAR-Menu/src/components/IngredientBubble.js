import { Vector3, MathUtils } from "three";
import sources from "./ingredientSources.json";

const aliases = new Map(Object.entries(sources).map(([name, [, mesh]]) => [mesh, name]));
const extraNames = {
  "Folha de alface": "Alface", "Fatia de tomate": "Tomate", "Batata assada": "Batata",
  "Porção de arroz": "Arroz", "Grão de arroz": "Arroz", "Peito de frango grelhado": "Frango",
  "Alho assado": "Alho", "Gomo de limão": "Limão", "Rodela de limão": "Limão",
  "Folha de alecrim": "Alecrim", "Lombo de atum": "Atum", "Brócolo": "Brócolos",
  "Tomate Pedaco": "Tomate", "garlic Pedaco": "Alho", "aubergine Pedaco": "Beringela",
  "zucchini Pedaco": "Courgette", "Manjericao": "Manjericão", "Camarao": "Camarão",
  "Limao": "Limão", "Parmesao": "Parmesão", "Pimento": "Pimentos", "Cogumelo": "Cogumelos",
  "Azeitona": "Azeitonas", "Gema Ovo": "Ovo", "Ovo 01 clara": "Ovo", "Ovo 01 gema": "Ovo",
  "Crosta Massa Pizza": "Massa de pizza", "Queijo mozzarella": "Mozzarella", "Cabeça de polvo": "Polvo",
  "Pão superior": "Pão de hambúrguer", "Base de pão": "Pão de hambúrguer", "Penne": "Massa"
};
const number = new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 1 });
const fmt = value => number.format(Number(value));

export function stockLevel(row, portion) {
  if (!row?.current_stock_quantity?.trim() || !row.reorder_threshold_quantity?.trim()) return null;
  const quantity = Number(row.current_stock_quantity);
  const threshold = Number(row.reorder_threshold_quantity);
  if (!Number.isFinite(quantity) || !Number.isFinite(threshold) || threshold < 0) return null;
  if (quantity <= 0 || (portion && quantity < portion)) return "red";
  if (quantity <= threshold) return "yellow";
  return "green";
}

const labels = { green: "Disponível", yellow: "Stock baixo", red: "Indisponível" };

function describe(item, { dish, dishes, catalog }) {
  if (item.sideId) {
    const side = dishes.find(d => d.id === "DISH" + String(item.sideId).padStart(3, "0"));
    if (!side) return {};
    const counts = side.ingredients.map(part => {
      const row = catalog.get(part.name)?.stock;
      if (row?.unit !== part.unit || !stockLevel(row) || !(part.quantity > 0)) return null;
      return { doses: Math.floor(Number(row.current_stock_quantity) / part.quantity),
        level: stockLevel(row, part.quantity) };
    });
    const details = { energy: side.calories + " kcal estimadas por dose" };
    if (!counts.length || counts.includes(null)) return details;
    const doses = Math.min(...counts.map(c => c.doses));
    const level = doses < 1 ? "red" : counts.some(c => c.level === "yellow") ? "yellow" : "green";
    return { ...details, level, quantity: fmt(doses) + (doses === 1 ? " dose" : " doses") };
  }
  const key = extraNames[item.name] || aliases.get(item.name) || item.name;
  const { stock, nutrition } = catalog.get(key) || {};
  const part = !item.replacement && dish.ingredients.find(i => i.name === key);
  const portion = part && part.unit === stock?.unit ? part.quantity : null;
  const level = stockLevel(stock, portion);
  return {
    level,
    quantity: level && fmt(stock.current_stock_quantity) + " " + stock.unit,
    serving: part && "Na receita · " + fmt(part.quantity) + " " + part.unit,
    energy: nutrition && fmt(nutrition.kcal_100g) + " kcal / 100 g · ref. USDA",
    macros: nutrition && "Proteína " + fmt(nutrition.protein_100g) + " g · Hidratos " +
      fmt(nutrition.carbs_100g) + " g · Gordura " + fmt(nutrition.fat_100g) + " g"
  };
}

export function createBubble(container, context) {
  const card = document.createElement("aside");
  card.className = "food-bubble";
  card.hidden = true;
  card.setAttribute("aria-live", "polite");
  const line = document.createElement("div");
  line.className = "food-pointer";
  line.hidden = true;
  container.append(line, card);
  const local = new Vector3();
  const point = new Vector3();
  let selected;

  function close() {
    selected = null;
    card.hidden = line.hidden = true;
  }

  function inspect(item, hit) {
    if (!item) return close();
    if (selected === item && item.amount > 0) {
      item.toggle();
      close();
      return;
    }
    selected = item;
    if (hit) local.copy(item.layer.worldToLocal(hit.point.clone()));
    else {
      const mesh = item.meshes[0];
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      local.copy(mesh.geometry.boundingSphere.center);
      item.layer.worldToLocal(mesh.localToWorld(local));
    }
    if (!item.amount) item.toggle();
    const info = describe(item, context);
    card.replaceChildren();
    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.setAttribute("aria-label", "Fechar detalhes");
    dismiss.textContent = "×";
    dismiss.onclick = close;
    card.append(dismiss);
    function add(tag, text) {
      if (!text) return;
      const element = document.createElement(tag);
      element.textContent = text;
      card.append(element);
    }
    card.dataset.level = info.level || "unknown";
    add("strong", item.name);
    add("b", info.level ? labels[info.level] + " · " + info.quantity : "Stock sem dados");
    add("small", info.serving);
    add("span", info.energy || "Nutrição sem dados");
    add("small", info.macros);
    if (info.level) add("small", "Stock de demonstração");
  }

  function update(camera, visible, inAR) {
    if (!selected) return;
    if (!selected.amount || !selected.layer.visible || !selected.layer.parent) return close();
    point.copy(local);
    selected.layer.localToWorld(point).project(camera);
    const w = container.clientWidth, h = container.clientHeight;
    if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1) {
      // Num grupo com várias peças, seguir outra peça quando a primeira sair do ecrã.
      for (const mesh of selected.meshes) {
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        point.copy(mesh.geometry.boundingSphere.center).applyMatrix4(mesh.matrixWorld).project(camera);
        if (Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1) break;
      }
    }
    const x = MathUtils.clamp((1 + point.x) * w / 2, 4, w - 4);
    const y = MathUtils.clamp((1 - point.y) * h / 2, 4, h - 4);
    card.hidden = !visible || Math.abs(point.z) > 1;
    line.hidden = card.hidden;
    if (card.hidden) return;
    const cw = card.offsetWidth, ch = card.offsetHeight;
    const top = inAR ? 65 : 9;
    const bottom = h - (inAR ? 100 : 65) - ch;
    const left = MathUtils.clamp(x - cw / 2, 8, w - cw - 8);
    const above = y - ch - 34;
    const cy = above >= top ? Math.min(above, Math.max(top, bottom)) : Math.min(y + 34, Math.max(top, bottom));
    card.style.transform = "translate(" + left + "px," + cy + "px)";
    const dx = left + cw / 2 - x, dy = cy + ch / 2 - y;
    line.style.width = Math.hypot(dx, dy) + "px";
    line.style.transform = "translate(" + x + "px," + y + "px) rotate(" + Math.atan2(dy, dx) + "rad)";
  }
  return { inspect, update, close };
}
