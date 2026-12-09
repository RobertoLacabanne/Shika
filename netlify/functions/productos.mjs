import { datos, fotos, json, error, leerJSON, autorizado, nuevoId, slug, actualizarCatalogo, ErrorHttp } from "../lib/comun.mjs";

const CLAVE = "catalogo";
const leerCatalogo = async () => (await datos().get(CLAVE, { type: "json" })) || [];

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
  const portada = (await datos().get("ajustes", { type: "json" }))?.portada?.foto;
  if (portada) quedan.add(portada);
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

  const responder = async (fn) => {
    try { return await fn(); } catch (e) { return error(e.message, e.estado || 400); }
  };

  if (req.method === "POST" || req.method === "PUT") {
    const entrada = await leerJSON(req);
    if (!entrada) return error("Datos inválidos.");
    return responder(async () => {
      let antes = [];
      let nueva = true;
      const prenda = await actualizarCatalogo((lista) => {
        antes = [...lista];
        const i = id ? lista.findIndex((p) => p.id === id) : -1;
        if (id && i < 0) throw new ErrorHttp("No encontramos esa prenda.", 404);
        nueva = i < 0;
        const previa = i >= 0 ? lista[i] : {};
        const prenda = limpiar(entrada, previa);
        // Si mientras Shika editaba se vendió algo, no se pisa: se aplica solo
        // la diferencia que ella cargó (tallesBase = stock que vio al abrir la prenda).
        if (!nueva && Array.isArray(entrada.tallesBase)) {
          const base = Object.fromEntries(entrada.tallesBase.map((t) => [t.talle, Number(t.stock) || 0]));
          const actual = Object.fromEntries(previa.talles.map((t) => [t.talle, t.stock]));
          for (const t of prenda.talles) {
            if (t.talle in base && t.talle in actual) t.stock = Math.max(0, actual[t.talle] + (t.stock - base[t.talle]));
          }
        }
        if (i >= 0) lista[i] = prenda; else lista.unshift(prenda);
        return prenda;
      });
      const despues = (await leerCatalogo());
      await limpiarFotos(antes, despues);
      return json(prenda, nueva ? 201 : 200);
    });
  }

  if (req.method === "PATCH" && id) {
    // cambios rápidos desde la lista: publicar/pausar, destacar
    const cambios = (await leerJSON(req)) || {};
    return responder(async () => json(await actualizarCatalogo((lista) => {
      const p = lista.find((x) => x.id === id);
      if (!p) throw new ErrorHttp("No encontramos esa prenda.", 404);
      if ("publicada" in cambios) p.publicada = !!cambios.publicada;
      if ("destacada" in cambios) p.destacada = !!cambios.destacada;
      if ("nuevo" in cambios) p.nuevo = !!cambios.nuevo;
      p.actualizada = new Date().toISOString();
      return p;
    })));
  }

  if (req.method === "DELETE" && id) {
    return responder(async () => {
      let antes = [];
      await actualizarCatalogo((lista) => {
        antes = [...lista];
        const i = lista.findIndex((p) => p.id === id);
        if (i < 0) throw new ErrorHttp("No encontramos esa prenda.", 404);
        lista.splice(i, 1);
      });
      await limpiarFotos(antes, await leerCatalogo());
      return json({ ok: true });
    });
  }

  return error("Método no permitido", 405);
};

export const config = { path: ["/api/productos", "/api/productos/:id"] };
