import { fotos, json, error, autorizado, nuevoId } from "../lib/comun.mjs";

const TIPOS = ["image/webp", "image/jpeg", "image/png"];
const MAX = 4 * 1024 * 1024; // las fotos llegan ya achicadas desde el navegador

export default async (req) => {
  if (req.method !== "POST") return error("Método no permitido", 405);
  if (!autorizado(req)) return error("Tenés que entrar al panel.", 401);
  const tipo = (req.headers.get("content-type") || "").split(";")[0];
  if (!TIPOS.includes(tipo)) return error("Ese archivo no es una imagen compatible.");
  const datos = await req.arrayBuffer();
  if (!datos.byteLength) return error("La imagen llegó vacía.");
  if (datos.byteLength > MAX) return error("La imagen es demasiado pesada.");
  const clave = `f-${nuevoId()}`;
  await fotos().set(clave, datos, { metadata: { tipo } });
  return json({ clave }, 201);
};

export const config = { path: "/api/fotos" };
