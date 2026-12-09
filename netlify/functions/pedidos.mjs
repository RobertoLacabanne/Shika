import { datos, json, error, leerJSON, autorizado, leerAjustes, precioFinal, conTransferencia, actualizarCatalogo, ErrorHttp } from "../lib/comun.mjs";
import { randomBytes } from "node:crypto";
import { pedidosStore, moverStock, actualizarPedido, cancelarVencidos, horasParaPagar, venceEl } from "../lib/pedidos.mjs";

const pedidos = pedidosStore;
const ESTADOS = ["pendiente", "pagado", "enviado", "entregado", "cancelado"];
const t = (v, max = 120) => String(v ?? "").trim().slice(0, max);

const formatoNumero = (n) => `SH-${String(n).padStart(4, "0")}`;

// Guarda el pedido con el próximo número libre. La escritura "solo si es nuevo"
// garantiza que dos compras simultáneas nunca reciban el mismo número.
async function guardarConNumero(pedido) {
  let n = ((await datos().get("contador-pedidos", { type: "json" })) || 0) + 1;
  for (let intento = 0; intento < 50; intento++, n++) {
    pedido.numero = formatoNumero(n);
    const w = await pedidosStore().setJSON(pedido.numero, pedido, { onlyIfNew: true });
    if (w.modified) {
      await datos().setJSON("contador-pedidos", n).catch(() => {});
      return pedido.numero;
    }
  }
  throw new ErrorHttp("No pudimos registrar el pedido. Probá de nuevo.", 503);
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
    let items;
    try {
      items = await actualizarCatalogo((catalogo) => {
        const lista = [];
        for (const it of pedidosItems) {
          const p = catalogo.find((x) => x.id === it.id && x.publicada);
          const cantidad = Math.max(1, Math.min(20, Math.floor(Number(it.cantidad) || 1)));
          const talle = p?.talles.find((x) => x.talle === it.talle);
          if (!p || !talle) throw new ErrorHttp("Una de las prendas ya no está disponible. Revisá tu carrito.", 409);
          if (talle.stock < cantidad)
            throw new ErrorHttp(`De “${p.nombre}” talle ${talle.talle} ${talle.stock ? `quedan ${talle.stock}` : "no queda stock"}. Ajustá tu carrito.`, 409);
          talle.stock -= cantidad; // se descuenta acá mismo: validar y reservar es una sola operación
          const color = p.colores.find((c) => c.nombre === it.color)?.nombre || "";
          lista.push({ id: p.id, nombre: p.nombre, talle: talle.talle, color, cantidad, precio: precioFinal(p), foto: p.fotos[0] || "" });
        }
        return lista;
      });
    } catch (err) {
      return error(err.message, err.estado || 500);
    }
    const subtotal = items.reduce((a, x) => a + x.precio * x.cantidad, 0);
    const descuentoPct = ajustes.descuentoTransferencia || 0;
    const total = conTransferencia(subtotal, descuentoPct);
    const pedido = {
      numero: "",
      clave: randomBytes(9).toString("base64url"),
      creado: new Date().toISOString(),
      estado: "pendiente",
      cliente: { nombre, telefono, email: t(e.cliente?.email, 80), nota: t(e.cliente?.nota, 400) },
      entrega, items, subtotal, descuentoPct, descuento: subtotal - total, total,
    };
    try {
      await guardarConNumero(pedido);
    } catch (err) {
      await moverStock(items, +1); // si no se pudo registrar, la reserva se devuelve
      return error(err.message, err.estado || 500);
    }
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
    const { estado } = (await leerJSON(req)) || {};
    if (!ESTADOS.includes(estado)) return error("Estado inválido.");
    let anterior = null;
    let p;
    try {
      p = await actualizarPedido(numero, (x) => {
        if (!x) throw new ErrorHttp("No encontramos ese pedido.", 404);
        anterior = x.estado;
        if (estado !== x.estado) {
          x.estado = estado;
          x.historial = [...(x.historial || []), { estado, fecha: new Date().toISOString() }];
          if (estado !== "cancelado") delete x.cancelacionAutomatica;
        }
        return x;
      });
    } catch (err) { return error(err.message, err.estado || 500); }
    // cancelar devuelve el stock; reactivar un cancelado lo vuelve a descontar
    if (anterior !== "cancelado" && estado === "cancelado") await moverStock(p.items, +1);
    if (anterior === "cancelado" && estado !== "cancelado") await moverStock(p.items, -1);
    return json(p);
  }

  return error("Método no permitido", 405);
};

export const config = { path: ["/api/pedidos", "/api/pedidos/:numero"] };
