import { getDishPreview } from "../../api/_lib/publicMeta";

// Link preview for a shared dish: photo + "Dish · Restaurant".
export async function generateMetadata({ params }) {
  const resolved = await params;
  const dishId = Array.isArray(resolved?.id) ? resolved.id[0] : resolved?.id;
  const dish = await getDishPreview(dishId);
  if (!dish || dish.private || !dish.name) return {};

  const title = dish.restaurantName ? `${dish.name} · ${dish.restaurantName}` : dish.name;
  const stars = dish.rating ? `${"★".repeat(dish.rating)}${"☆".repeat(5 - dish.rating)} ` : "";
  const place = [dish.restaurantName, dish.city].filter(Boolean).join(", ");
  const description = dish.ownerName
    ? dish.isRestaurant
      ? `${stars}${dish.ownerName} lo consiglia${place ? ` da ${place}` : ""} su DishList`
      : `La ricetta di ${dish.ownerName} su DishList`
    : "Su DishList";

  return {
    title: `${title} | DishList`,
    description,
    openGraph: {
      siteName: "DishList",
      type: "article",
      title,
      description,
      images: dish.image ? [{ url: dish.image, alt: dish.name }] : ["/logo-real.png"],
    },
    twitter: {
      card: dish.image ? "summary_large_image" : "summary",
      title,
      description,
      images: dish.image ? [dish.image] : ["/logo-real.png"],
    },
  };
}

export default function DishLayout({ children }) {
  return children;
}
