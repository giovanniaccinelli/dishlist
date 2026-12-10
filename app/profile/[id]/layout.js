import { getProfilePreview } from "../../api/_lib/publicMeta";

// Link preview for a shared profile: name + profile photo. Nothing else is exposed.
export async function generateMetadata({ params }) {
  const resolved = await params;
  const userId = Array.isArray(resolved?.id) ? resolved.id[0] : resolved?.id;
  const profile = await getProfilePreview(userId);
  if (!profile || !profile.displayName) return {};

  const title = `${profile.displayName} su DishList`;
  const description = `I piatti, i ristoranti e le ricette di ${profile.displayName}.`;
  return {
    title,
    description,
    openGraph: {
      siteName: "DishList",
      type: "profile",
      title,
      description,
      images: profile.photo ? [{ url: profile.photo, alt: profile.displayName }] : ["/logo-real.png"],
    },
    twitter: { card: "summary", title, description },
  };
}

export default function ProfileLayout({ children }) {
  return children;
}
