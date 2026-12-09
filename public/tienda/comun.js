// Piezas compartidas de la tienda: íconos, cabecera, carrito, pie, tarjetas.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const pesos = (n) => "$" + Number(n || 0).toLocaleString("es-AR");
export const icono = (id, extra = "") => `<svg class="i" ${extra}><use href="#i-${id}"/></svg>`;
export const foto = (k) => (k ? `/img/${k}` : "");
export const precioFinal = (p) => (p.sale && p.precioSale ? p.precioSale : p.precio);
export const conTransf = (monto, d) => (d ? Math.round(monto * (1 - d / 100)) : monto);
export const hayStock = (p) => p.talles.some((t) => t.stock > 0);
export const urlProducto = (p) => `/producto.html?p=${encodeURIComponent(p.slug)}-${p.id}`;
export const urlCategoria = (c) => `/tienda.html?c=${encodeURIComponent(c)}`;
const MONO = "/assets/marca/monograma.png";
const FIRMA = "/assets/marca/firma.png";

// ───────── Íconos ─────────
document.body.insertAdjacentHTML("afterbegin", `
<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <symbol id="i-bolsa" viewBox="0 0 24 24"><path d="M6 7h12l1 13H5Z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/></symbol>
  <symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h10"/></symbol>
  <symbol id="i-x" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></symbol>
  <symbol id="i-mas" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
  <symbol id="i-menos" viewBox="0 0 24 24"><path d="M5 12h14"/></symbol>
  <symbol id="i-ig" viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".6"/></symbol>
  <symbol id="i-wa" viewBox="0 0 24 24"><path d="M4 20l1.3-4A8 8 0 1 1 8.3 19Z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-2-2l.8-1-1-2Z"/></symbol>
  <symbol id="i-banco" viewBox="0 0 24 24"><path d="M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/></symbol>
  <symbol id="i-camion" viewBox="0 0 24 24"><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></symbol>
  <symbol id="i-chat" viewBox="0 0 24 24"><path d="M5 18.5 3.5 21V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v10.5a2 2 0 0 1-2 2Z"/><path d="M8 9h8M8 13h5"/></symbol>
  <symbol id="i-flecha" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></symbol>
  <symbol id="i-copiar" viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></symbol>
  <symbol id="i-check" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></symbol>
  <symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></symbol>
  <symbol id="i-corazon" viewBox="0 0 24 24"><path d="M12 20.5s-8-4.7-8-11A4.5 4.5 0 0 1 12 6.6a4.5 4.5 0 0 1 8 2.9c0 6.3-8 11-8 11Z"/></symbol>
</svg>`);

// ───────── Datos ─────────
async function getJSON(url) {
  const r = await fetch(url);
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.error || "No pudimos cargar la tienda. Probá de nuevo.");
  return d;
}
let _datos;
export function cargar() {
  _datos ||= Promise.all([getJSON("/api/productos"), getJSON("/api/ajustes")]).then(([productos, ajustes]) => ({ productos, ajustes }));
  return _datos;
}

// ───────── Toast ─────────
document.body.insertAdjacentHTML("beforeend", `<div class="toast" role="status" aria-live="polite"><svg viewBox="0 0 24 24"><use href="#i-corazon"/></svg><span></span></div>`);
let tt;
export function avisar(texto, tipo = "") {
  const t = $(".toast"); $("span", t).textContent = texto;
  t.classList.toggle("error", tipo === "error"); t.classList.add("ver");
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove("ver"), tipo === "error" ? 4500 : 2600);
}

// ───────── Carrito (localStorage) ─────────
const CLAVE = "shika-carrito";
export const carrito = {
  leer: () => { try { return JSON.parse(localStorage.getItem(CLAVE)) || []; } catch { return []; } },
  guardar(items) { localStorage.setItem(CLAVE, JSON.stringify(items)); pintarCuenta(true); },
  agregar(item) {
    const items = this.leer();
    const ya = items.find((x) => x.id === item.id && x.talle === item.talle && x.color === item.color);
    if (ya) ya.cantidad += item.cantidad; else items.push(item);
    this.guardar(items);
  },
  vaciar() { localStorage.removeItem(CLAVE); pintarCuenta(); },
  cantidad() { return this.leer().reduce((a, x) => a + x.cantidad, 0); },
};

// Cruza el carrito con el catálogo actual: precios al día y stock disponible
export function carritoAlDia(productos) {
  return carrito.leer().map((it) => {
    const p = productos.find((x) => x.id === it.id);
    const talle = p?.talles.find((t) => t.talle === it.talle);
    return { ...it, p, stock: talle?.stock ?? 0, precio: p ? precioFinal(p) : 0, ok: !!p && !!talle && talle.stock >= it.cantidad };
  });
}

function pintarCuenta(salto) {
  const n = carrito.cantidad();
  $$(".cuenta-carrito").forEach((c) => {
    c.textContent = n; c.hidden = !n;
    if (salto) { c.classList.add("salta"); setTimeout(() => c.classList.remove("salta"), 300); }
  });
}

// ───────── Cabecera, menú, carrito y pie ─────────
export async function montarMarco({ actual = "" } = {}) {
  const { productos, ajustes } = await cargar().catch(() => ({ productos: [], ajustes: { categorias: [] } }));
  const conProductos = ajustes.categorias.filter((c) => productos.some((p) => p.categoria === c));
  const haySale = productos.some((p) => p.sale);
  const links = [
    ...conProductos.slice(0, 4).map((c) => `<a href="${urlCategoria(c)}" ${actual === c ? 'aria-current="page"' : ""}>${esc(c)}</a>`),
    `<a href="/tienda.html" ${actual === "todo" ? 'aria-current="page"' : ""}>Ver todo</a>`,
    haySale ? `<a class="sale" href="/tienda.html?c=sale" ${actual === "sale" ? 'aria-current="page"' : ""}>Sale</a>` : "",
  ].join("");
  const avisos = (ajustes.avisos || "").split("·").map((s) => s.trim()).filter(Boolean);

  document.body.insertAdjacentHTML("afterbegin", `
    ${avisos.length ? `<div class="avisos">${avisos.map((a) => `<span>${esc(a)}</span>`).join("")}</div>` : ""}
    <header class="cab">
      <div class="contenedor cab-in">
        <div style="display:flex;align-items:center">
          <button class="ico-btn solo-movil" id="abrir-menu" aria-label="Abrir menú">${icono("menu")}</button>
          <nav class="cab-nav" aria-label="Categorías">${links}</nav>
        </div>
        <a class="logo" href="/" aria-label="Indumentaria Shika · Inicio"><img class="mono" src="${MONO}" alt=""><img class="firma" src="${FIRMA}" alt="Indumentaria Shika"></a>
        <div class="cab-der">
          ${ajustes.instagram ? `<a class="ico-btn" href="https://instagram.com/${esc(ajustes.instagram)}" target="_blank" rel="noopener" aria-label="Instagram">${icono("ig")}</a>` : ""}
          <button class="ico-btn" id="abrir-carrito" aria-label="Abrir carrito">${icono("bolsa")}<span class="cuenta cuenta-carrito num" hidden>0</span></button>
        </div>
      </div>
    </header>
    <div class="menu-movil" id="menu-movil">
      <div class="velo" data-cerrar></div>
      <nav aria-label="Menú">
        <button class="ico-btn cerrar" data-cerrar aria-label="Cerrar menú">${icono("x")}</button>
        <a href="/">Inicio</a>${links}
      </nav>
    </div>
    <div class="carrito" id="carrito" role="dialog" aria-modal="true" aria-label="Tu carrito">
      <div class="velo" data-cerrar></div>
      <aside>
        <header><h2>Tu carrito</h2><button class="ico-btn" data-cerrar aria-label="Cerrar carrito">${icono("x")}</button></header>
        <div class="items" id="carrito-items"></div>
        <footer id="carrito-pie"></footer>
      </aside>
    </div>`);

  document.body.insertAdjacentHTML("beforeend", `
    <footer class="pie">
      <div class="contenedor">
        <div class="pie-grid">
          <div><img class="mono" src="${MONO}" alt=""><img class="firma" src="${FIRMA}" alt="Indumentaria Shika"></div>
          <div><h4 class="versal">Tienda</h4><ul>
            ${conProductos.map((c) => `<li><a href="${urlCategoria(c)}">${esc(c)}</a></li>`).join("")}
            <li><a href="/tienda.html">Ver todo</a></li></ul></div>
          <div class="contacto"><h4 class="versal">Contacto</h4><ul>
            ${ajustes.whatsapp ? `<li><a href="https://wa.me/${esc(ajustes.whatsapp)}" target="_blank" rel="noopener">${icono("wa")}WhatsApp</a></li>` : ""}
            ${ajustes.instagram ? `<li><a href="https://instagram.com/${esc(ajustes.instagram)}" target="_blank" rel="noopener">${icono("ig")}@${esc(ajustes.instagram)}</a></li>` : ""}
          </ul></div>
        </div>
        <div class="legal"><span>© ${new Date().getFullYear()} Indumentaria Shika</span><span>Pagás por transferencia · sin intermediarios</span></div>
      </div>
    </footer>`);

  const abrir = (el) => { el.classList.add("abierto"); document.documentElement.style.overflow = "hidden"; };
  const cerrar = (el) => { el.classList.remove("abierto"); document.documentElement.style.overflow = ""; };
  $("#abrir-menu").addEventListener("click", () => abrir($("#menu-movil")));
  $("#abrir-carrito").addEventListener("click", () => abrirCarrito());
  $$("[data-cerrar]").forEach((b) => b.addEventListener("click", () => { cerrar($("#menu-movil")); cerrar($("#carrito")); }));
  addEventListener("keydown", (e) => { if (e.key === "Escape") { cerrar($("#menu-movil")); cerrar($("#carrito")); } });
  addEventListener("scroll", () => $(".cab").classList.toggle("con-sombra", scrollY > 8), { passive: true });
  pintarCuenta();
  // en el celular los avisos rotan de a uno
  const av = $$(".avisos span");
  if (av.length) {
    let i = 0; av[0].classList.add("on");
    if (av.length > 1) setInterval(() => { av[i].classList.remove("on"); i = (i + 1) % av.length; av[i].classList.add("on"); }, 3800);
  }
  return { productos, ajustes };
}

export async function abrirCarrito() {
  const { productos, ajustes } = await cargar();
  const el = $("#carrito");
  el.classList.add("abierto"); document.documentElement.style.overflow = "hidden";
  pintarCarrito(productos, ajustes);
}

function pintarCarrito(productos, ajustes) {
  const items = carritoAlDia(productos);
  const cont = $("#carrito-items"), pie = $("#carrito-pie");
  if (!items.length) {
    cont.innerHTML = `<div class="vacio"><img src="${MONO}" alt=""><h3>Tu carrito está vacío</h3><p>Elegí tus prendas favoritas y aparecen acá.</p></div>`;
    pie.innerHTML = `<a class="btn btn-borde btn-bloque" href="/tienda.html">Ver la tienda</a>`;
    return;
  }
  cont.innerHTML = items.map((it, i) => `
    <div class="item">
      <a href="${it.p ? urlProducto(it.p) : "#"}"><img src="${foto(it.foto)}" alt=""></a>
      <div>
        <h4>${esc(it.nombre)}</h4>
        <div class="det">Talle ${esc(it.talle)}${it.color ? ` · ${esc(it.color)}` : ""}</div>
        <span class="cantidad"><button data-i="${i}" data-d="-1" aria-label="Restar">${icono("menos")}</button><output class="num">${it.cantidad}</output><button data-i="${i}" data-d="1" aria-label="Sumar">${icono("mas")}</button></span>
      </div>
      <div class="der"><b class="num">${pesos(it.precio * it.cantidad)}</b><button class="quitar" data-quitar="${i}">Quitar</button></div>
      ${!it.ok ? `<p class="aviso-stock">${!it.p ? "Esta prenda ya no está disponible." : it.stock ? `Quedan ${it.stock} en este talle.` : "Se agotó este talle."}</p>` : ""}
    </div>`).join("");
  const sub = items.filter((x) => x.ok).reduce((a, x) => a + x.precio * x.cantidad, 0);
  const d = ajustes.descuentoTransferencia;
  pie.innerHTML = `
    <div class="fila-total"><span>Subtotal</span><b class="num">${pesos(sub)}</b></div>
    ${d ? `<div class="fila-total acento"><span>Descuento por transferencia (${d}%)</span><b class="num">−${pesos(sub - conTransf(sub, d))}</b></div>` : ""}
    <div class="fila-total grande"><span>Total</span><b class="num">${pesos(conTransf(sub, d))}</b></div>
    <div class="fila-total"><span>El envío se coordina por WhatsApp</span></div>
    <a class="btn btn-tinta btn-bloque" href="/checkout.html" ${items.some((x) => !x.ok) ? 'aria-disabled="true" onclick="return false" style="opacity:.45"' : ""}>Finalizar compra</a>`;

  $$("[data-d]", cont).forEach((b) => b.addEventListener("click", () => {
    const lista = carrito.leer(); const it = lista[+b.dataset.i];
    it.cantidad = Math.max(1, it.cantidad + +b.dataset.d);
    if (+b.dataset.d > 0 && it.cantidad > items[+b.dataset.i].stock) { it.cantidad = items[+b.dataset.i].stock || 1; avisar("No hay más stock de ese talle.", "error"); }
    carrito.guardar(lista); pintarCarrito(productos, ajustes);
  }));
  $$("[data-quitar]", cont).forEach((b) => b.addEventListener("click", () => {
    const lista = carrito.leer(); lista.splice(+b.dataset.quitar, 1); carrito.guardar(lista); pintarCarrito(productos, ajustes);
  }));
}

// ───────── Tarjeta de producto ─────────
export function tarjeta(p, ajustes) {
  const agotada = !hayStock(p);
  const final = precioFinal(p);
  const d = ajustes.descuentoTransferencia;
  return `
  <a class="tarj aparece${agotada ? " agotada" : ""}" href="${urlProducto(p)}">
    <div class="foto">
      <img src="${foto(p.fotos[0])}" alt="${esc(p.nombre)}" loading="lazy">
      ${p.fotos[1] ? `<img class="alt" src="${foto(p.fotos[1])}" alt="" loading="lazy">` : ""}
      <div class="marcas">
        ${agotada ? '<span class="marca-tag agotado">Agotado</span>' : ""}
        ${!agotada && p.nuevo ? '<span class="marca-tag nuevo">Nuevo</span>' : ""}
        ${!agotada && p.sale ? '<span class="marca-tag sale">Sale</span>' : ""}
      </div>
      <span class="ver">Ver prenda</span>
    </div>
    <div class="info">
      <span class="cat versal">${esc(p.categoria)}</span>
      <h3>${esc(p.nombre)}</h3>
      <div class="precios"><span class="precio num">${pesos(final)}</span>${p.sale && p.precioSale ? `<span class="tachado num">${pesos(p.precio)}</span>` : ""}</div>
      ${d ? `<div class="transf"><b class="num">${pesos(conTransf(final, d))}</b> con transferencia</div>` : ""}
    </div>
  </a>`;
}

// Aparición suave al hacer scroll
export function animarAparicion(raiz = document) {
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("visto"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
  $$(".aparece:not(.visto)", raiz).forEach((el) => io.observe(el));
}

export const esqueletos = (n) => Array.from({ length: n }, () => `<div><div class="esq esq-tarj"></div><div class="esq" style="height:14px;width:60%;margin-top:12px"></div><div class="esq" style="height:14px;width:35%;margin-top:8px"></div></div>`).join("");
