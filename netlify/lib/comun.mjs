import { getStore } from "@netlify/blobs";
import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";

// ── Almacenes ──
// "datos": documentos JSON (catálogo y ajustes de la tienda)
// "fotos": imágenes de las prendas, ya recortadas en el navegador
export const datos = () => getStore({ name: "datos", consistency: "strong" });
export const fotos = () => getStore({ name: "fotos", consistency: "strong" });

// ── Respuestas ──
export const json = (cuerpo, estado = 200, extra = {}) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
export const error = (mensaje, estado = 400) => json({ error: mensaje }, estado);

// ── Sesión del panel ──
// La contraseña vive en la variable de entorno ADMIN_PASSWORD (Netlify → Site configuration → Environment variables).
// El token es "vencimiento.firma", firmado con HMAC; dura 30 días.
const DURACION_MS = 30 * 24 * 60 * 60 * 1000;
const secreto = () => {
  const s = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD;
  if (!s) throw new Error("Falta configurar ADMIN_PASSWORD");
  return s;
};
const firmar = (texto) => createHmac("sha256", secreto()).update(texto).digest("base64url");

export function crearToken() {
  const vence = String(Date.now() + DURACION_MS);
  return `${vence}.${firmar(vence)}`;
}

export function contraseñaValida(intento) {
  const real = process.env.ADMIN_PASSWORD;
  if (!real || typeof intento !== "string") return false;
  const a = Buffer.from(firmar(intento));
  const b = Buffer.from(firmar(real));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function autorizado(req) {
  const h = req.headers.get("authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  const [vence, firma] = token.split(".");
  if (!vence || !firma || Number(vence) < Date.now()) return false;
  const esperada = Buffer.from(firmar(vence));
  const recibida = Buffer.from(firma);
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
}

// ── Utilidades ──
export const nuevoId = () => Date.now().toString(36) + randomBytes(3).toString("hex");

export const slug = (texto) =>
  String(texto || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    .slice(0, 60) || "prenda";

export async function leerJSON(req) {
  try { return await req.json(); } catch { return null; }
}

// ── Ajustes por defecto ──
// Los datos de cobro quedan vacíos a propósito: los completa Shika desde "Datos de la tienda".
export const AJUSTES_BASE = {
  nombre: "Indumentaria Shika",
  whatsapp: "",
  instagram: "",
  descuentoTransferencia: null,
  banco: { alias: "", cbu: "", titular: "", entidad: "" },
  avisos: "",
  categorias: ["Conjuntos", "Tops", "Calzas", "Bikers", "Shorts", "Remeras", "Buzos y camperas"],
};
