import { cancelarVencidos } from "../lib/pedidos.mjs";

// Cada hora, al minuto 17 (UTC): libera las reservas de pedidos que no se pagaron a tiempo.
export default async () => {
  const cancelados = await cancelarVencidos();
  if (cancelados.length) console.log("Pedidos cancelados por falta de pago:", cancelados.join(", "));
};

export const config = { schedule: "17 * * * *" };
