import { datos, json, error, leerJSON, autorizado, leerAjustes, precioFinal, conTransferencia } from "../lib/comun.mjs";
import { randomBytes } from "node:crypto";
import { pedidosStore, moverStock, cancelarVencidos, horasParaPagar, venceEl } from "../lib/pedidos.mjs";

const pedidos = pedidosStore;
const ESTADOS = ["pendiente", "pagado", "enviado", "entregado", "cancelado"];
const t = (v, max = 120) => String(v ?? "").trim().slice(0, max);

const leerCatalogo = async () => (await datos().get("catalogo", { type: "json" })) || [];

async function siguienteNumero() {
  const actual = (await datos().get("contador-pedidos", { type: "json" })) || 0;
  const n = actual + 1;
  await datos().setJSON("contador-pedidos", n);
  return `SH-${String(n).padStart(4, "0")}`;
}

// Lo que ve la clienta: sin datos internos
const publico = (p, ajustes, horas) => ({
  vence: p.estado === "pendiente" ? venceEl(p, horas) : null,
  cancelacionAutomatica: !!p.cancelacionAutomatica,
  numero: p.numero, creado: p.creado, estado: p.estado, cliente: { nombre: p.cliente.nombre },
  entrega: p.entrega, items: p.items, subtotal: p.subtotal, descuento: p.descuento, total: p.total,
  descuentoPct: p.descuentoPct,
  pago: { ...ajustes.banco, whatsapp: ajustes.whatsapp },
});

export default async (req, context) => {
  const numero = context.params?.numero;
  const admin = autorizado(req);

  // ── Crear pedido (público) ──
  if (req.method === "POST" && !numero) {
    const e = await leerJSON(req);
    if (!e) return error("Datos inválidos.");
    const nombre = t(e.cliente?.nombre, 80);
    const telefono = t(e.cliente?.telefono, 25).replace(/[^\d+]/g, "");
    if (nombre.length < 2) return error("Contanos tu nombre y apellido.");
    if (telefono.replace(/\D/g, "").length < 8) return error("Revisá tu número de WhatsApp.");
    const tipo = e.entrega?.tipo === "retiro" ? "retiro" : "envio";
    const ajustes = await leerAjustes();
    if (tipo === "retiro" && !ajustes.retiro) return error("Por ahora no hay retiro en persona.");
    const entrega = tipo === "retiro"
      ? { tipo, detalle: ajustes.retiro }
      : {
          tipo,
          direccion: t(e.entrega?.direccion, 120), ciudad: t(e.entrega?.ciudad, 60),
          provincia: t(e.entrega?.provincia, 40), cp: t(e.entrega?.cp, 10),
        };
    if (tipo === "envio" && (!entrega.direccion || !entrega.ciudad || !entrega.provincia || !entrega.cp))
      return error("Completá la dirección de envío.");

    const pedidosItems = (Array.isArray(e.items) ? e.items : []).slice(0, 30);
    if (!pedidosItems.length) return error("Tu carrito está vacío.");
    const catalogo = await leerCatalogo();
    const items = [];
    for (const it of pedidosItems) {
      const p = catalogo.find((x) => x.id === it.id && x.publicada);
      const cantidad = Math.max(1, Math.min(20, Math.floor(Number(it.cantidad) || 1)));
      const talle = p?.talles.find((x) => x.talle === it.talle);
      if (!p || !talle) return error("Una de las prendas ya no está disponible. Revisá tu carrito.", 409);
      const ya = items.filter((x) => x.id === p.id && x.talle === talle.talle).reduce((a, x) => a + x.cantidad, 0);
      if (talle.stock < cantidad + ya)
        return error(`De “${p.nombre}” talle ${talle.talle} ${talle.stock ? `quedan ${talle.stock}` : "no queda stock"}. Ajustá tu carrito.`, 409);
      const color = p.colores.find((c) => c.nombre === it.color)?.nombre || "";
      const precio = precioFinal(p);
      items.push({ id: p.id, nombre: p.nombre, talle: talle.talle, color, cantidad, precio, foto: p.fotos[0] || "" });
    }
    const subtotal = items.reduce((a, x) => a + x.precio * x.cantidad, 0);
    const descuentoPct = ajustes.descuentoTransferencia || 0;
    const total = conTransferencia(subtotal, descuentoPct);
    const pedido = {
      numero: await siguienteNumero(),
      clave: randomBytes(9).toString("base64url"),
      creado: new Date().toISOString(),
      estado: "pendiente",
      cliente: { nombre, telefono, email: t(e.cliente?.email, 80), nota: t(e.cliente?.nota, 400) },
      entrega, items, subtotal, descuentoPct, descuento: subtotal - total, total,
    };
    await pedidos().setJSON(pedido.numero, pedido);
    await moverStock(items, -1);
    return json({ numero: pedido.numero, clave: pedido.clave }, 201);
  }

  // ── Ver un pedido ──
  if (req.method === "GET" && numero) {
    let p = await pedidos().get(numero, { type: "json" });
    const clave = new URL(req.url).searchParams.get("k");
    if (!p || (!admin && clave !== p.clave)) return error("No encontramos ese pedido.", 404);
    const ajustes = await leerAjustes();
    const horas = await horasParaPagar(ajustes);
    if (p.estado === "pendiente" && horas && new Date(venceEl(p, horas)) < new Date()) {
      await cancelarVencidos();
      p = await pedidos().get(numero, { type: "json" });
    }
    return json(admin ? p : publico(p, ajustes, horas));
  }

  if (!admin) return error("Tenés que entrar al panel.", 401);

  // ── Lista para el panel ──
  if (req.method === "GET") {
    await cancelarVencidos();
    const { blobs } = await pedidos().list();
    const claves = blobs.map((b) => b.key).sort().reverse().slice(0, 300);
    const lista = (await Promise.all(claves.map((k) => pedidos().get(k, { type: "json" })))).filter(Boolean);
    return json(lista);
  }

  // ── Cambiar estado ──
  if (req.method === "PATCH" && numero) {
    const p = await pedidos().get(numero, { type: "json" });
    if (!p) return error("No encontramos ese pedido.", 404);
    const { estado } = (await leerJSON(req)) || {};
    if (!ESTADOS.includes(estado)) return error("Estado inválido.");
    if (estado === p.estado) return json(p);
    // cancelar devuelve el stock; reactivar un cancelado lo vuelve a descontar
    if (estado === "cancelado") await moverStock(p.items, +1);
    if (p.estado === "cancelado") await moverStock(p.items, -1);
    p.estado = estado;
    p.historial = [...(p.historial || []), { estado, fecha: new Date().toISOString() }];
    await pedidos().setJSON(numero, p);
    return json(p);
  }

  return error("Método no permitido", 405);
};

export const config = { path: ["/api/pedidos", "/api/pedidos/:numero"] };
