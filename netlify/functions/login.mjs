import { json, error, leerJSON, contraseñaValida, crearToken, autorizado } from "../lib/comun.mjs";

export default async (req) => {
  if (req.method === "GET") return json({ ok: autorizado(req) });
  if (req.method !== "POST") return error("Método no permitido", 405);
  if (!process.env.ADMIN_PASSWORD) return error("El panel todavía no tiene contraseña configurada.", 503);
  const cuerpo = await leerJSON(req);
  // pequeña pausa para desalentar intentos por fuerza bruta
  await new Promise((r) => setTimeout(r, 400));
  if (!contraseñaValida(cuerpo?.password)) return error("La contraseña no es correcta.", 401);
  return json({ token: crearToken() });
};

export const config = { path: "/api/login" };
