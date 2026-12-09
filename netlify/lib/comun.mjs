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
  retiro: "",
  envios: "",
  cancelarSinPagoHoras: 48,
  portada: { foto: "", titulo: "", bajada: "" },
  categorias: ["Conjuntos", "Tops", "Calzas", "Bikers", "Shorts", "Remeras", "Buzos y camperas"],
};

// Precio final de una prenda (con sale si corresponde) y con descuento por transferencia
export const precioFinal = (p) => (p.sale && p.precioSale ? p.precioSale : p.precio);
export const conTransferencia = (monto, desc) =>
  desc ? Math.round(monto * (1 - desc / 100)) : monto;

export const leerAjustes = async () => {
  const g = (await datos().get("ajustes", { type: "json" })) || {};
  return {
    ...AJUSTES_BASE, ...g,
    banco: { ...AJUSTES_BASE.banco, ...(g.banco || {}) },
    portada: { ...AJUSTES_BASE.portada, ...(g.portada || {}) },
  };
};

// Error con código HTTP, para cortar una actualización y responderle a la clienta
export class ErrorHttp extends Error {
  constructor(mensaje, estado = 400) { super(mensaje); this.estado = estado; }
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Lee un documento JSON, lo modifica con `fn` y lo guarda SOLO si nadie lo cambió
// en el medio (escritura condicional por ETag). Si otro pedido o el panel lo
// tocaron justo antes, vuelve a leer y reintenta. Así dos compras simultáneas
// nunca pisan el stock una de la otra.
export async function actualizarJSON(store, clave, fn, inicial) {
  for (let intento = 0; intento < 10; intento++) {
    const actual = await store.getWithMetadata(clave, { type: "json" });
    const doc = actual ? actual.data : structuredClone(inicial);
    const resultado = await fn(doc);
    const w = await store.setJSON(clave, doc, actual ? { onlyIfMatch: actual.etag } : { onlyIfNew: true });
    if (w.modified) return resultado;
    await espera(40 * (intento + 1) + Math.random() * 60);
  }
  throw new ErrorHttp("Hay mucho movimiento en la tienda en este momento. Probá de nuevo en unos segundos.", 503);
}

export const actualizarCatalogo = (fn) => actualizarJSON(datos(), "catalogo", fn, []);
