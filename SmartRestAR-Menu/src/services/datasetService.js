
import Papa from "papaparse";

// Lê um ficheiro CSV da pasta public/data
function readCSV(fileName) {
  return new Promise((resolve, reject) => {
    Papa.parse(`/data/${fileName}`, {
      download: true,
      header: true,
      skipEmptyLines: true,

      complete: (result) => {
        if (result.errors.length > 0) {
          reject(result.errors);
          return;
        }

        resolve(result.data);
      },

      error: (error) => reject(error),
    });
  });
}

// Carrega e relaciona os dados do SmartRest-AR
export async function loadMenuDataset() {
  try {
    const [
      dishes,
      ingredients,
      dishIngredients,
      assets,
    ] = await Promise.all([
      readCSV("dishes.csv"),
      readCSV("ingredients.csv"),
      readCSV("dish_ingredients.csv"),
      readCSV("dish_assets.csv"),
    ]);

    // Criar um mapa de ingredientes para os encontrar pelo ID
    const ingredientsMap = new Map(
      ingredients.map((ingredient) => [
        ingredient.ingredient_id,
        ingredient,
      ])
    );

    // Criar um mapa de assets
    const assetsMap = new Map(
      assets.map((asset) => [
        asset.dish_id,
        asset,
      ])
    );

    // Relacionar ingredientes com cada prato
    const recipesMap = new Map();

    dishIngredients.forEach((relation) => {
      const dishId = relation.dish_id;

      if (!recipesMap.has(dishId)) {
        recipesMap.set(dishId, []);
      }

      const ingredient = ingredientsMap.get(
        relation.ingredient_id
      );

      if (!ingredient) return;

      recipesMap.get(dishId).push({
        id: ingredient.ingredient_id,
        name: ingredient.ingredient_name,
        quantity: Number(relation.quantity_per_serving),
        unit: relation.unit,
        estimatedCost: Number(
          relation.estimated_line_cost_eur
        ),
      });
    });

    // Construir a lista final de pratos
    const menu = dishes.map((dish) => {
      const asset = assetsMap.get(dish.dish_id);

      return {
        id: dish.dish_id,
        name: dish.dish_name,
        category: dish.category,
        description: dish.description,
        price: Number(dish.price_eur),
        calories: Number(dish.estimated_kcal_per_serving),
        allergens: dish.allergen_tags_estimated
          ? dish.allergen_tags_estimated.split(";")
          : [],
        ingredients: recipesMap.get(dish.dish_id) || [],
        image: asset?.image_path || dish.image_path,
        model3D: asset?.model_3d_path || dish.model_3d_path,
      };
    });

    return menu;

  } catch (error) {
    console.error(
      "Erro ao carregar o dataset SmartRest-AR:",
      error
    );

    throw error;
  }
}
