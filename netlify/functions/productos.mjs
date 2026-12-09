import { datos, fotos, json, error, leerJSON, autorizado, nuevoId, slug } from "../lib/comun.mjs";

const CLAVE = "catalogo";
const leerCatalogo = async () => (await datos().get(CLAVE, { type: "json" })) || [];
const guardarCatalogo = (lista) => datos().setJSON(CLAVE, lista);

// Montos y stock son enteros: "21.900", "$21900" y 21900 valen lo mismo
const entero = (v) => {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  const d = String(v ?? "").replace(/\D/g, "");
  return d ? Number(d) : null;
};
const texto = (v, max) => String(v ?? "").trim().slice(0, max);

function limpiar(entrada, previa = {}) {
  const nombre = texto(entrada.nombre, 80);
  const precio = entero(entrada.precio);
  if (!nombre) throw new Error("Poné un nombre para la prenda.");
  if (!precio) throw new Error("Poné el precio de lista.");
  const sale = !!entrada.sale;
  const precioSale = sale ? entero(entrada.precioSale) : null;
  if (sale && (!precioSale || precioSale >= precio)) throw new Error("El precio en sale tiene que ser menor al de lista.");
  const talles = (Array.isArray(entrada.talles) ? entrada.talles : [])
    .map((t) => ({ talle: texto(t.talle, 12), stock: entero(t.stock) ?? 0 }))
    .filter((t) => t.talle)
    .slice(0, 20);
  const colores = (Array.isArray(entrada.colores) ? entrada.colores : [])
    .map((c) => ({ nombre: texto(c.nombre, 30), hex: /^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : "#cccccc" }))
    .filter((c) => c.nombre)
    .slice(0, 12);
  const listaFotos = (Array.isArray(entrada.fotos) ? entrada.fotos : [])
    .filter((k) => typeof k === "string" && /^[a-z0-9-]{6,60}$/.test(k))
    .slice(0, 10);
  const ahora = new Date().toISOString();
  return {
    id: previa.id || nuevoId(),
    slug: slug(nombre),
    nombre,
    categoria: texto(entrada.categoria, 40),
    descripcion: texto(entrada.descripcion, 1200),
    precio,
    sale,
    precioSale,
    fotos: listaFotos,
    talles,
    colores,
    nuevo: !!entrada.nuevo,
    destacada: !!entrada.destacada,
    publicada: entrada.publicada !== false,
    creada: previa.creada || ahora,
    actualizada: ahora,
  };
}

// Borra del almacén las fotos que ya no usa ninguna prenda
async function limpiarFotos(antes, despues) {
  const quedan = new Set(despues.flatMap((p) => p.fotos));
  const sobran = [...new Set(antes.flatMap((p) => p.fotos))].filter((k) => !quedan.has(k));
  await Promise.all(sobran.map((k) => fotos().delete(k).catch(() => {})));
}

export default async (req, context) => {
  const id = context.params?.id;
  const admin = autorizado(req);

  if (req.method === "GET") {
    const lista = await leerCatalogo();
    if (admin) return json(id ? lista.find((p) => p.id === id) || null : lista);
    const publicas = lista.filter((p) => p.publicada && p.fotos.length);
    if (id) {
      const p = publicas.find((x) => x.id === id || x.slug === id);
      return p ? json(p, 200, { "cache-control": "public, max-age=30" }) : error("No encontramos esa prenda.", 404);
    }
    return json(publicas, 200, { "cache-control": "public, max-age=30" });
  }

  if (!admin) return error("Tenés que entrar al panel.", 401);

  if (req.method === "POST" || req.method === "PUT") {
    const entrada = await leerJSON(req);
    if (!entrada) return error("Datos inválidos.");
    const lista = await leerCatalogo();
    const i = id ? lista.findIndex((p) => p.id === id) : -1;
    if (id && i < 0) return error("No encontramos esa prenda.", 404);
    let prenda;
    try { prenda = limpiar(entrada, i >= 0 ? lista[i] : {}); }
    catch (e) { return error(e.message); }
    const antes = [...lista];
    if (i >= 0) lista[i] = prenda; else lista.unshift(prenda);
    await guardarCatalogo(lista);
    await limpiarFotos(antes, lista);
    return json(prenda, i >= 0 ? 200 : 201);
  }

  if (req.method === "PATCH" && id) {
    // cambios rápidos desde la lista: publicar/pausar, reordenar
    const cambios = (await leerJSON(req)) || {};
    const lista = await leerCatalogo();
    const p = lista.find((x) => x.id === id);
    if (!p) return error("No encontramos esa prenda.", 404);
    if ("publicada" in cambios) p.publicada = !!cambios.publicada;
    if ("destacada" in cambios) p.destacada = !!cambios.destacada;
    if ("nuevo" in cambios) p.nuevo = !!cambios.nuevo;
    p.actualizada = new Date().toISOString();
    await guardarCatalogo(lista);
    return json(p);
  }

  if (req.method === "DELETE" && id) {
    const lista = await leerCatalogo();
    const resto = lista.filter((p) => p.id !== id);
    if (resto.length === lista.length) return error("No encontramos esa prenda.", 404);
    await guardarCatalogo(resto);
    await limpiarFotos(lista, resto);
    return json({ ok: true });
  }

  return error("Método no permitido", 405);
};

export const config = { path: ["/api/productos", "/api/productos/:id"] };
