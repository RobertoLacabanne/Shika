# Indumentaria Shika — tienda online

Tienda de ropa deportiva con panel de carga propio. Corre en Netlify: páginas estáticas, funciones y Netlify Blobs para guardar prendas y fotos. No hay base de datos aparte.

## Estructura

- `public/` — lo que se publica.
  - `index.html` — página "muy pronto", que después reemplaza la tienda.
  - `admin/` — panel de Shika (`/admin`): prendas, fotos, talles, stock y datos de cobro.
  - `assets/marca/` — logo, monograma y firma.
- `netlify/functions/` — API.
  - `login` — `POST /api/login` con la contraseña, devuelve un token de 30 días.
  - `productos` — `GET/POST /api/productos` y `GET/PUT/PATCH/DELETE /api/productos/:id`.
  - `fotos` — `POST /api/fotos`: recibe la foto ya recortada a 4:5 en el navegador.
  - `img` — `GET /img/:clave`: sirve las fotos con caché larga.
  - `ajustes` — `GET/PUT /api/ajustes`: descuento por transferencia, alias/CBU, WhatsApp, categorías.
- `maqueta/` — bocetos estáticos de diseño (no se publican).

## Variables de entorno (Netlify → Site configuration → Environment variables)

| Variable | Para qué |
|---|---|
| `ADMIN_PASSWORD` | Contraseña del panel. Obligatoria. |
| `SESSION_SECRET` | Opcional. Si se cambia, se cierran todas las sesiones abiertas. |

## Probar en local

```bash
npm install
ADMIN_PASSWORD=algo netlify dev
```

El panel queda en http://localhost:8888/admin/.
