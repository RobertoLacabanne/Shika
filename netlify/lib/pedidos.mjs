import { getStore } from "@netlify/blobs";
import { leerAjustes, actualizarCatalogo, actualizarJSON } from "./comun.mjs";

export const pedidosStore = () => getStore({ name: "pedidos", consistency: "strong" });
export const HORAS_POR_DEFECTO = 48;

// Suma o resta stock de los ítems de un pedido (signo -1 descuenta, +1 devuelve)
export function moverStock(items, signo) {
  return actualizarCatalogo((lista) => {
    for (const it of items) {
      const p = lista.find((x) => x.id === it.id);
      const talle = p?.talles.find((x) => x.talle === it.talle);
      if (talle) talle.stock = Math.max(0, talle.stock + signo * it.cantidad);
    }
  });
}

// Cambia un pedido solo si nadie lo modificó en el medio (p. ej. la cancelación
// automática y Shika marcándolo como pagado al mismo tiempo).
export const actualizarPedido = (numero, fn) => actualizarJSON(pedidosStore(), numero, fn, null);

// Horas que tiene la clienta para pagar antes de que se libere la reserva (0 = nunca)
export async function horasParaPagar(ajustes) {
  const a = ajustes || (await leerAjustes());
  const h = a.cancelarSinPagoHoras;
  return h === 0 ? 0 : Number(h) > 0 ? Number(h) : HORAS_POR_DEFECTO;
}

export const venceEl = (p, horas) => (horas ? new Date(new Date(p.creado).getTime() + horas * 3600e3).toISOString() : null);

// Cancela los pedidos "pendiente" que pasaron el plazo y devuelve el stock.
// Se ejecuta cada hora (función programada) y también cuando Shika abre sus pedidos.
export async function cancelarVencidos(ahora = Date.now()) {
  const horas = await horasParaPagar();
  if (!horas) return [];
  const store = pedidosStore();
  const { blobs } = await store.list();
  const cancelados = [];
  for (const { key } of blobs) {
    const p = await store.get(key, { type: "json" });
    if (!p || p.estado !== "pendiente") continue;
    if (new Date(venceEl(p, horas)).getTime() > ahora) continue;
    // primero se marca cancelado (si justo lo pagaron, no se toca); recién después vuelve el stock
    const cancelado = await actualizarPedido(key, (x) => {
      if (!x || x.estado !== "pendiente") return false;
      x.estado = "cancelado";
      x.cancelacionAutomatica = true;
      x.historial = [...(x.historial || []), { estado: "cancelado", fecha: new Date(ahora).toISOString(), nota: `Sin pago después de ${horas} h` }];
      return true;
    });
    if (!cancelado) continue;
    await moverStock(p.items, +1);
    cancelados.push(p.numero);
  }
  return cancelados;
}
