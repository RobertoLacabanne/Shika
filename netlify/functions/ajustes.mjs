import { datos, json, error, leerJSON, autorizado, AJUSTES_BASE, leerAjustes } from "../lib/comun.mjs";

const CLAVE = "ajustes";
const t = (v, max = 120) => String(v ?? "").trim().slice(0, max);

export default async (req) => {
  const actuales = await leerAjustes();

  if (req.method === "GET") return json(actuales, 200, autorizado(req) ? {} : { "cache-control": "public, max-age=30" });
  if (req.method !== "PUT") return error("Método no permitido", 405);
  if (!autorizado(req)) return error("Tenés que entrar al panel.", 401);

  const e = (await leerJSON(req)) || {};
  const desc = e.descuentoTransferencia === "" || e.descuentoTransferencia == null ? null : Number(e.descuentoTransferencia);
  if (desc !== null && !(desc >= 0 && desc <= 60)) return error("El descuento por transferencia tiene que estar entre 0 y 60 %.");
  const horasTxt = e.cancelarSinPagoHoras;
  const horas = horasTxt === "" || horasTxt == null ? 48 : Number(horasTxt);
  if (!(horas === 0 || (horas > 0 && horas <= 720))) return error("El plazo para pagar tiene que estar entre 1 y 720 horas (o 0 para no cancelar nunca).");
  const whatsapp = t(e.whatsapp, 20).replace(/\D/g, "");
  if (whatsapp && whatsapp.length < 10) return error("Revisá el WhatsApp: poné el número con código de área, sin el 0 ni el 15.");
  const cbu = t(e.banco?.cbu, 22).replace(/\D/g, "");
  if (cbu && cbu.length !== 22) return error("El CBU/CVU tiene que tener 22 números.");
  const categorias = (Array.isArray(e.categorias) ? e.categorias : actuales.categorias)
    .map((c) => t(c, 40)).filter(Boolean).filter((c, i, a) => a.indexOf(c) === i).slice(0, 30);

  const nuevos = {
    nombre: t(e.nombre, 60) || AJUSTES_BASE.nombre,
    whatsapp,
    instagram: t(e.instagram, 40).replace(/^@/, ""),
    descuentoTransferencia: desc,
    banco: { alias: t(e.banco?.alias, 40), cbu, titular: t(e.banco?.titular, 80), entidad: t(e.banco?.entidad, 60) },
    avisos: t(e.avisos, 160),
    retiro: t(e.retiro, 200),
    cancelarSinPagoHoras: horas,
    envios: t(e.envios, 200),
    portada: {
      foto: /^[a-z0-9-]{6,60}$/.test(e.portada?.foto || "") ? e.portada.foto : "",
      titulo: t(e.portada?.titulo, 80),
      bajada: t(e.portada?.bajada, 160),
    },
    categorias,
  };
  await datos().setJSON(CLAVE, nuevos);
  return json(nuevos);
};

export const config = { path: "/api/ajustes" };
