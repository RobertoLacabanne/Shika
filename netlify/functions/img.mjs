import { fotos } from "../lib/comun.mjs";

export default async (req, context) => {
  const clave = context.params?.clave || "";
  if (!/^[a-z0-9-]{6,60}$/.test(clave)) return new Response("No encontrada", { status: 404 });
  const r = await fotos().getWithMetadata(clave, { type: "arrayBuffer" });
  if (!r) return new Response("No encontrada", { status: 404 });
  return new Response(r.data, {
    headers: {
      "content-type": r.metadata?.tipo || "image/webp",
      // cada foto tiene clave única y nunca cambia: se puede cachear para siempre
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
};

export const config = { path: "/img/:clave" };
