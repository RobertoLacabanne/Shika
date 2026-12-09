// Panel de Indumentaria Shika — sin dependencias ni compilación.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $("#app");

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pesos = (n) => "$" + Number(n || 0).toLocaleString("es-AR");
const soloNumero = (v) => Number(String(v ?? "").replace(/\D/g, "")) || 0;
const icono = (id, extra = "") => `<svg class="i" ${extra}><use href="#i-${id}"/></svg>`;

// ───────── Sesión y API ─────────
const TOKEN = "shika-panel-token";
let token = localStorage.getItem(TOKEN) || "";

async function api(ruta, opciones = {}) {
  const r = await fetch(ruta, {
    ...opciones,
    headers: {
      ...(opciones.body && !(opciones.body instanceof Blob) ? { "content-type": "application/json" } : {}),
      ...(opciones.headers || {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  let datos = null;
  try { datos = await r.json(); } catch {}
  if (r.status === 401 && ruta !== "/api/login") { cerrarSesion(); throw new Error("Tu sesión venció. Volvé a entrar."); }
  if (!r.ok) throw new Error(datos?.error || "Algo falló. Probá de nuevo en un rato.");
  return datos;
}

function cerrarSesion() {
  token = ""; localStorage.removeItem(TOKEN);
  $("#panel").hidden = true; $("#login").hidden = false; document.body.dataset.vista = "login";
  setTimeout(() => $("#clave").focus(), 50);
}

$("#form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("button[type=submit]", e.target);
  btn.disabled = true; btn.textContent = "Entrando…"; $("#login-error").textContent = "";
  try {
    const { token: t } = await api("/api/login", { method: "POST", body: JSON.stringify({ password: $("#clave").value }) });
    token = t; localStorage.setItem(TOKEN, t); $("#clave").value = "";
    entrar();
  } catch (err) {
    $("#login-error").textContent = err.message;
    $("#clave").select();
  } finally { btn.disabled = false; btn.textContent = "Entrar"; }
});
$("#ver-clave").addEventListener("click", () => {
  const i = $("#clave"); i.type = i.type === "password" ? "text" : "password";
});
$("#salir").addEventListener("click", async () => {
  if (await confirmar("¿Salir del panel?", "Vas a tener que volver a poner la contraseña para entrar.", "Salir")) cerrarSesion();
});

// ───────── Avisos y confirmaciones ─────────
let toastTimer;
function avisar(texto, tipo = "") {
  const t = $(".toast");
  $("#toast-txt").textContent = texto;
  t.classList.toggle("error", tipo === "error");
  t.classList.add("ver");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("ver"), tipo === "error" ? 4500 : 2600);
}

function confirmar(titulo, texto, si = "Sí") {
  const d = $("#confirmar");
  $("#conf-tit").textContent = titulo; $("#conf-txt").textContent = texto; $("#conf-si").textContent = si;
  d.showModal();
  return new Promise((ok) => {
    const fin = (v) => { d.close(); $("#conf-si").onclick = $("#conf-no").onclick = null; ok(v); };
    $("#conf-si").onclick = () => fin(true);
    $("#conf-no").onclick = () => fin(false);
    d.oncancel = () => fin(false);
  });
}

// ───────── Estado ─────────
let catalogo = [];
let ajustes = null;
let filtro = "todas";
let busqueda = "";
let editando = null;      // copia de la prenda que se está editando
let sucio = false;        // hay cambios sin guardar

const fotoUrl = (k) => `/img/${k}`;

async function cargarDatos() {
  [catalogo, ajustes] = await Promise.all([api("/api/productos"), api("/api/ajustes")]);
}

// ───────── Router ─────────
async function entrar() {
  $("#login").hidden = true; $("#panel").hidden = false;
  app.innerHTML = `<div class="prendas">${'<div class="esqueleto esq-prenda"></div>'.repeat(4)}</div>`;
  try { await cargarDatos(); cargarPedidos().catch(() => {}); } catch (e) { avisar(e.message, "error"); }
  if (!location.hash) location.hash = "#/prendas"; else ruta();
}

window.addEventListener("hashchange", ruta);
window.addEventListener("beforeunload", (e) => { if (sucio) { e.preventDefault(); e.returnValue = ""; } });

let hashAnterior = location.hash;
async function ruta() {
  if (!token) return;
  if (sucio && !location.hash.startsWith("#/prenda") && !location.hash.startsWith("#/nueva")) {
    const salir = await confirmar("¿Salir sin guardar?", "Hiciste cambios en esta prenda que todavía no guardaste.", "Salir igual");
    if (!salir) { history.replaceState(null, "", hashAnterior); return; }
    sucio = false;
  }
  hashAnterior = location.hash;
  const [, sec, id] = location.hash.split("/");
  const seccion = sec || "prendas";
  $$("[data-sec]").forEach((a) => {
    const activa = a.dataset.sec === seccion || (a.dataset.sec === "prendas" && (seccion === "nueva" || seccion === "prenda"));
    activa ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
  window.scrollTo(0, 0);
  app.style.animation = "none"; app.offsetHeight; app.style.animation = "";
  if (seccion === "nueva") return vistaEditar(null);
  if (seccion === "prenda") return vistaEditar(id);
  if (seccion === "datos") return vistaDatos();
  if (seccion === "pedidos") return vistaPedidos();
  if (seccion === "portada") return vistaPortada();
  return vistaPrendas();
}

// ───────── Vista: lista de prendas ─────────
const FILTROS = [
  ["todas", "Todas", () => true],
  ["nuevo", "Nuevos ingresos", (p) => p.nuevo],
  ["destacada", "Destacadas", (p) => p.destacada],
  ["sale", "Sale", (p) => p.sale],
  ["poco", "Con poco stock", (p) => p.talles.some((t) => t.stock <= 2)],
  ["pausada", "Pausadas", (p) => !p.publicada],
];
const stockTotal = (p) => p.talles.reduce((a, t) => a + t.stock, 0);
const claseTalle = (u) => (u === 0 ? "cero" : u <= 2 ? "poco" : "");

function vistaPrendas() {
  document.body.dataset.vista = "prendas";
  if (!catalogo.length) {
    app.innerHTML = `
      <div class="cabecera"><div><h1>Tus <em>prendas</em></h1><p>Acá vas a ver todo lo que cargues.</p></div></div>
      <div class="vacio">
        <img src="/assets/marca/monograma.png" alt="">
        <h2>Todavía no cargaste prendas</h2>
        <div class="corazon"><svg viewBox="0 0 24 24"><use href="#i-corazon"/></svg></div>
        <p>Sacale fotos a tu primera prenda con el celu, poné nombre, precio y talles, y ya queda en la tienda.</p>
        <a class="btn btn-tinta" href="#/nueva">${icono("mas")}Cargar mi primera prenda</a>
      </div>`;
    return;
  }
  const publicadas = catalogo.filter((p) => p.publicada).length;
  const sinStock = catalogo.reduce((a, p) => a + p.talles.filter((t) => t.stock === 0).length, 0);
  app.innerHTML = `
    <div class="cabecera">
      <div>
        <h1>Tus <em>prendas</em></h1>
        <p class="num">${publicadas} publicada${publicadas === 1 ? "" : "s"} · ${catalogo.length - publicadas} pausada${catalogo.length - publicadas === 1 ? "" : "s"}${sinStock ? ` · ${sinStock} talle${sinStock === 1 ? "" : "s"} sin stock` : ""}</p>
      </div>
      <div class="acciones"><a class="btn btn-tinta" href="#/nueva">${icono("mas")}Cargar prenda</a></div>
    </div>
    <div class="filtros" role="toolbar" aria-label="Filtrar prendas">
      ${FILTROS.map(([k, n, f]) => `<button class="chip" data-f="${k}" aria-pressed="${filtro === k}">${n} <b class="num">${catalogo.filter(f).length}</b></button>`).join("")}
      <label class="buscar">${icono("buscar")}<input type="search" id="buscar" placeholder="Buscar por nombre…" aria-label="Buscar prenda" value="${esc(busqueda)}"></label>
    </div>
    <div class="prendas" id="lista"></div>`;
  pintarLista();
  $$(".filtros .chip").forEach((c) => c.addEventListener("click", () => {
    filtro = c.dataset.f;
    $$(".filtros .chip").forEach((o) => o.setAttribute("aria-pressed", o === c));
    pintarLista();
  }));
  $("#buscar").addEventListener("input", (e) => { busqueda = e.target.value; pintarLista(); });
}

function pintarLista() {
  const f = FILTROS.find(([k]) => k === filtro)[2];
  const q = busqueda.trim().toLowerCase();
  const lista = catalogo.filter(f).filter((p) => !q || p.nombre.toLowerCase().includes(q) || p.categoria.toLowerCase().includes(q));
  $("#lista").innerHTML = (lista.length ? lista.map(tarjeta).join("") : `<p class="sin-resultados">No hay prendas que coincidan.</p>`) +
    `<a class="prenda-nueva" href="#/nueva"><span class="circ">${icono("mas")}</span><span><strong>Cargar prenda</strong><br><span>Sacale fotos y publicala en un minuto</span></span></a>`;
  $$("#lista .switch input").forEach((sw) => sw.addEventListener("change", () => cambiarPublicada(sw.dataset.id, sw.checked, sw)));
}

function tarjeta(p) {
  const portada = p.fotos[0];
  return `
  <article class="prenda${p.publicada ? "" : " pausada"}">
    <a class="prenda-link" href="#/prenda/${p.id}" aria-label="Editar ${esc(p.nombre)}"></a>
    <div class="foto">
      ${portada ? `<img class="real" src="${fotoUrl(portada)}" alt="" loading="lazy">` : `<img class="agua" src="/assets/marca/monograma.png" alt="">`}
      <div class="etiquetas">
        ${p.nuevo ? '<span class="tag nuevo">Nuevo</span>' : ""}
        ${p.destacada ? '<span class="tag">Destacada</span>' : ""}
        ${p.sale ? '<span class="tag sale">Sale</span>' : ""}
        ${!p.publicada ? '<span class="tag pausa">Pausada</span>' : ""}
        ${!portada ? '<span class="tag pausa">Sin fotos</span>' : ""}
      </div>
      ${p.fotos.length ? `<span class="fotos-cant num">${icono("foto")}${p.fotos.length}</span>` : ""}
    </div>
    <div class="cuerpo">
      <span class="cat versal">${esc(p.categoria || "Sin categoría")}</span>
      <h3>${esc(p.nombre)}</h3>
      <div class="precios">${p.sale ? `<span class="precio num">${pesos(p.precioSale)}</span><span class="tachado num">${pesos(p.precio)}</span>` : `<span class="precio num">${pesos(p.precio)}</span>`}</div>
      <div class="talles">${p.talles.map((t) => `<span class="talle ${claseTalle(t.stock)}">${esc(t.talle)}<small class="num">${t.stock}</small></span>`).join("")}</div>
    </div>
    <div class="pie-prenda">
      <label class="switch"><input type="checkbox" data-id="${p.id}" ${p.publicada ? "checked" : ""} aria-label="Publicada"><span>${p.publicada ? "Publicada" : "Pausada"}</span></label>
      <span class="num">${stockTotal(p)} u.</span>
    </div>
  </article>`;
}

async function cambiarPublicada(id, valor, sw) {
  try {
    const p = await api(`/api/productos/${id}`, { method: "PATCH", body: JSON.stringify({ publicada: valor }) });
    catalogo = catalogo.map((x) => (x.id === id ? p : x));
    avisar(valor ? `“${p.nombre}” volvió a la tienda` : `“${p.nombre}” quedó pausada`);
    vistaPrendas();
  } catch (e) { sw.checked = !valor; avisar(e.message, "error"); }
}

// ───────── Vista: cargar / editar prenda ─────────
const PRESETS = {
  letras: ["XS", "S", "M", "L", "XL"],
  unico: ["Único"],
  numerico: ["1", "2", "3", "4", "5"],
};

function vistaEditar(id) {
  const existente = id ? catalogo.find((p) => p.id === id) : null;
  if (id && !existente) { avisar("No encontramos esa prenda.", "error"); location.hash = "#/prendas"; return; }
  document.body.dataset.vista = "editar";
  sucio = false;
  editando = existente ? structuredClone(existente) : {
    nombre: "", categoria: ajustes?.categorias?.[0] || "", descripcion: "", precio: "", sale: false, precioSale: null,
    fotos: [], talles: PRESETS.letras.map((t) => ({ talle: t, stock: 0 })), colores: [], nuevo: true, destacada: false, publicada: true,
  };
  editando.subiendo = [];  // fotos en proceso: {tmp, url, estado}
  const cats = [...new Set([...(ajustes?.categorias || []), editando.categoria].filter(Boolean))];

  app.innerHTML = `
    <a class="miga" href="#/prendas">${icono("atras")}Volver a tus prendas</a>
    <div class="cabecera">
      <div>
        <h1>${existente ? `Editar <em>prenda</em>` : `Nueva <em>prenda</em>`}</h1>
        <p>${existente ? "Cambiá lo que necesites y guardá." : "Completá lo básico y publicá. Todo lo demás lo podés ajustar después."}</p>
      </div>
    </div>
    <div class="form-grid">
      <div>
        <section class="bloque">
          <div class="bloque-tit"><span class="n">i.</span><h2>Fotos</h2><p>La primera es la portada · arrastrá para ordenar</p></div>
          <div class="fotos" id="fotos"></div>
          <input type="file" id="archivo" accept="image/*" multiple hidden>
          <div class="nota">${icono("info")}<span>Las fotos se achican y recortan solas a formato vertical (4:5) para que toda la tienda se vea pareja. Podés subirlas directo desde el celu, hasta 10 por prenda.</span></div>
        </section>

        <section class="bloque">
          <div class="bloque-tit"><span class="n">ii.</span><h2>Datos de la prenda</h2></div>
          <div class="campo">
            <label for="nombre">Nombre</label>
            <input class="input" id="nombre" maxlength="80" placeholder="Ej.: Conjunto Mila" value="${esc(editando.nombre)}" autocomplete="off">
          </div>
          <div class="fila">
            <div class="campo">
              <label for="cat">Categoría</label>
              <select class="input" id="cat">
                ${cats.map((c) => `<option ${c === editando.categoria ? "selected" : ""}>${esc(c)}</option>`).join("")}
                <option value="__nueva">+ Crear categoría…</option>
              </select>
              <input class="input" id="cat-nueva" placeholder="Nombre de la categoría" maxlength="40" hidden>
            </div>
            <div class="campo">
              <label for="precio">Precio de lista</label>
              <div class="prefijo"><span>$</span><input class="input num" id="precio" inputmode="numeric" placeholder="0" value="${editando.precio ? Number(editando.precio).toLocaleString("es-AR") : ""}"></div>
            </div>
          </div>
          <div class="campo">
            <label for="desc">Descripción <span style="color:var(--tenue);font-weight:400">· opcional</span></label>
            <textarea class="input" id="desc" maxlength="1200" placeholder="Ej.: Lycra suplex que no transparenta, tiro alto, ideal para entrenar.">${esc(editando.descripcion)}</textarea>
            <span class="ayuda">Contá la tela, el calce y cómo se lava. Dos o tres líneas alcanzan.</span>
          </div>
        </section>

        <section class="bloque">
          <div class="bloque-tit"><span class="n">iii.</span><h2>Talles y stock</h2><p class="num">Total: <b id="total-stock">0</b> unidades</p></div>
          <div class="presets">
            <button type="button" class="chip" data-preset="letras">XS a XL</button>
            <button type="button" class="chip" data-preset="unico">Talle único</button>
            <button type="button" class="chip" data-preset="numerico">Numérico (1 al 5)</button>
          </div>
          <table class="tabla-talles">
            <thead><tr><th>Talle</th><th>Estado</th><th>Unidades</th></tr></thead>
            <tbody id="talles"></tbody>
          </table>
          <form class="agregar-inline" id="form-talle">
            <input class="input" id="nuevo-talle" placeholder="Otro talle (ej.: XXL)" maxlength="12">
            <button class="btn btn-borde btn-sm">${icono("mas")}Agregar</button>
          </form>
        </section>

        <section class="bloque">
          <div class="bloque-tit"><span class="n">iv.</span><h2>Colores</h2><p>Opcional</p></div>
          <div class="colores" id="colores"></div>
          <form class="agregar-inline" id="form-color">
            <input type="color" id="color-hex" value="#9DAA92" aria-label="Elegir tono">
            <input class="input" id="color-nombre" placeholder="Nombre (ej.: Salvia)" maxlength="30">
            <button class="btn btn-borde btn-sm">${icono("mas")}Sumar</button>
          </form>
        </section>

        <section class="bloque">
          <div class="bloque-tit"><span class="n">v.</span><h2>Dónde aparece</h2></div>
          <div class="opciones">
            <label class="opcion"><input type="checkbox" id="op-nuevo" ${editando.nuevo ? "checked" : ""}><div><b>Nuevo ingreso</b><span>Sale en la sección "Nuevos ingresos" de la portada.</span></div></label>
            <label class="opcion"><input type="checkbox" id="op-destacada" ${editando.destacada ? "checked" : ""}><div><b>Destacada</b><span>Aparece arriba de todo, en la primera fila.</span></div></label>
            <label class="opcion"><input type="checkbox" id="op-sale" ${editando.sale ? "checked" : ""}><div><b>En sale</b><span>Muestra el precio anterior tachado.</span></div></label>
            <div class="precio-sale campo"><label for="psale">Precio en sale</label><div class="prefijo"><span>$</span><input class="input num" id="psale" inputmode="numeric" placeholder="0" value="${editando.precioSale ? Number(editando.precioSale).toLocaleString("es-AR") : ""}"></div></div>
          </div>
        </section>

        ${existente ? `
        <section class="bloque zona-peligro">
          <p>¿Ya no la vendés? Podés pausarla desde la lista o borrarla del todo.</p>
          <button type="button" class="btn btn-peligro" id="borrar">${icono("basura")}Borrar prenda</button>
        </section>` : ""}
      </div>

      <aside class="lateral">
        <div class="previa-wrap">
          <div class="previa">
            <div class="titulo"><span class="versal">Así se ve en la tienda</span></div>
            <div class="foto" id="previa-foto"></div>
            <h3 id="previa-nombre"></h3>
            <div class="precios" id="previa-precio"></div>
            <div class="transf" id="previa-transf"></div>
            <div class="talles" id="previa-talles"></div>
          </div>
        </div>
        <div class="bloque">
          <span class="versal" style="color:var(--suave)">Antes de publicar</span>
          <div class="corazon" style="margin:var(--e3) 0"><svg viewBox="0 0 24 24"><use href="#i-corazon"/></svg></div>
          <ul class="checklist" id="checklist"></ul>
        </div>
      </aside>
    </div>`;

  $("#publicar").textContent = existente ? (existente.publicada ? "Guardar cambios" : "Guardar y publicar") : "Publicar prenda";
  $("#guardar-pausada").textContent = existente?.publicada ? "Guardar y pausar" : "Guardar sin publicar";
  $("#estado-guardado").innerHTML = existente ? `${icono("nube")}Última edición: ${new Date(existente.actualizada).toLocaleDateString("es-AR", { day: "numeric", month: "long" })}` : "";

  pintarFotos(); pintarTalles(); pintarColores(); pintarPrevia();

  const marcar = () => { sucio = true; pintarPrevia(); };
  $("#nombre").addEventListener("input", (e) => { editando.nombre = e.target.value; marcar(); });
  $("#desc").addEventListener("input", (e) => { editando.descripcion = e.target.value; sucio = true; });
  for (const [sel, campo] of [["#precio", "precio"], ["#psale", "precioSale"]]) {
    $(sel).addEventListener("input", (e) => {
      const n = soloNumero(e.target.value);
      editando[campo] = n || null;
      e.target.value = n ? n.toLocaleString("es-AR") : "";
      marcar();
    });
  }
  $("#cat").addEventListener("change", (e) => {
    const nueva = e.target.value === "__nueva";
    $("#cat-nueva").hidden = !nueva;
    if (nueva) $("#cat-nueva").focus(); else editando.categoria = e.target.value;
    sucio = true;
  });
  $("#cat-nueva").addEventListener("input", (e) => { editando.categoria = e.target.value.trim(); sucio = true; });
  $("#op-nuevo").addEventListener("change", (e) => { editando.nuevo = e.target.checked; marcar(); });
  $("#op-destacada").addEventListener("change", (e) => { editando.destacada = e.target.checked; marcar(); });
  $("#op-sale").addEventListener("change", (e) => { editando.sale = e.target.checked; marcar(); if (e.target.checked) setTimeout(() => $("#psale").focus(), 30); });

  $$(".presets .chip").forEach((c) => c.addEventListener("click", () => {
    const previos = Object.fromEntries(editando.talles.map((t) => [t.talle, t.stock]));
    editando.talles = PRESETS[c.dataset.preset].map((t) => ({ talle: t, stock: previos[t] || 0 }));
    pintarTalles(); marcar();
  }));
  $("#talles").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const i = +b.dataset.i;
    if (b.dataset.quitar) editando.talles.splice(i, 1);
    else editando.talles[i].stock = Math.max(0, editando.talles[i].stock + +b.dataset.d);
    pintarTalles(); marcar();
  });
  $("#talles").addEventListener("change", (e) => {
    if (!e.target.matches("input")) return;
    editando.talles[+e.target.dataset.i].stock = Math.max(0, soloNumero(e.target.value));
    pintarTalles(); marcar();
  });
  $("#form-talle").addEventListener("submit", (e) => {
    e.preventDefault();
    const t = $("#nuevo-talle").value.trim().toUpperCase();
    if (!t) return;
    if (editando.talles.some((x) => x.talle.toUpperCase() === t)) return avisar("Ese talle ya está en la lista.", "error");
    editando.talles.push({ talle: t, stock: 0 }); $("#nuevo-talle").value = "";
    pintarTalles(); marcar();
  });
  $("#form-color").addEventListener("submit", (e) => {
    e.preventDefault();
    const nombre = $("#color-nombre").value.trim();
    if (!nombre) return $("#color-nombre").focus();
    editando.colores.push({ nombre, hex: $("#color-hex").value }); $("#color-nombre").value = "";
    pintarColores(); sucio = true;
  });
  $("#colores").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]"); if (!b) return;
    editando.colores.splice(+b.dataset.i, 1); pintarColores(); sucio = true;
  });
  $("#archivo").addEventListener("change", (e) => { subirFotos([...e.target.files]); e.target.value = ""; });
  $("#borrar")?.addEventListener("click", borrarPrenda);
}

// ── fotos ──
function pintarFotos() {
  const cont = $("#fotos");
  const lista = editando.fotos.map((k, i) => `
    <div class="mini" draggable="true" data-i="${i}">
      <img class="real" src="${fotoUrl(k)}" alt="">
      ${i === 0 ? '<span class="tag portada">Portada</span>' : `<button type="button" class="hacer-portada" data-portada="${i}">Portada</button>`}
      <button type="button" class="quitar" data-quitar="${i}" aria-label="Quitar foto">${icono("x")}</button>
    </div>`).join("");
  const subiendo = editando.subiendo.map((s) => `
    <div class="mini ${s.estado === "error" ? "fallo" : ""}">
      <img class="real" src="${s.url}" alt="">
      <div class="subiendo"><span>${s.estado === "error" ? "No se pudo subir" : "Subiendo…"}</span></div>
    </div>`).join("");
  const total = editando.fotos.length + editando.subiendo.length;
  const boton = total === 0
    ? `<label class="subir fotos-vacio" for="archivo">${icono("foto")}<span><b>Sumá las fotos de la prenda</b>Desde la cámara o la galería del celu</span></label>`
    : total < 10 ? `<label class="subir" for="archivo">${icono("foto", 'style="width:24px;height:24px"')}Sumar fotos<small>Cámara o galería</small></label>` : "";
  cont.innerHTML = lista + subiendo + boton;

  $$("[data-quitar]", cont).forEach((b) => b.addEventListener("click", () => { editando.fotos.splice(+b.dataset.quitar, 1); pintarFotos(); pintarPrevia(); sucio = true; }));
  $$("[data-portada]", cont).forEach((b) => b.addEventListener("click", () => { moverFoto(+b.dataset.portada, 0); }));
  // arrastrar para ordenar
  let origen = null;
  $$(".mini[draggable]", cont).forEach((m) => {
    m.addEventListener("dragstart", () => { origen = +m.dataset.i; m.classList.add("arrastrando"); });
    m.addEventListener("dragend", () => m.classList.remove("arrastrando"));
    m.addEventListener("dragover", (e) => { e.preventDefault(); m.classList.add("sobre"); });
    m.addEventListener("dragleave", () => m.classList.remove("sobre"));
    m.addEventListener("drop", (e) => { e.preventDefault(); m.classList.remove("sobre"); if (origen !== null) moverFoto(origen, +m.dataset.i); });
  });
}
function moverFoto(de, a) {
  if (de === a) return;
  const [k] = editando.fotos.splice(de, 1); editando.fotos.splice(a, 0, k);
  pintarFotos(); pintarPrevia(); sucio = true;
}

// Recorta al centro en 4:5 y achica a 1200×1500 como máximo
async function prepararFoto(archivo, { recortar = true, max = 1200 } = {}) {
  const bmp = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  const ratio = recortar ? 4 / 5 : bmp.width / bmp.height;
  let sw = bmp.width, sh = bmp.height;
  if (sw / sh > ratio) sw = Math.round(sh * ratio); else sh = Math.round(sw / ratio);
  const sx = Math.round((bmp.width - sw) / 2), sy = Math.round((bmp.height - sh) / 2);
  const ancho = Math.min(max, sw), alto = Math.round(ancho / ratio);
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho; lienzo.height = alto;
  const ctx = lienzo.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, ancho, alto);
  bmp.close?.();
  const blob = (await new Promise((r) => lienzo.toBlob(r, "image/webp", 0.86)));
  if (blob && blob.type === "image/webp") return blob;
  return new Promise((r) => lienzo.toBlob(r, "image/jpeg", 0.86));
}

async function subirFotos(archivos) {
  const lugar = 10 - editando.fotos.length - editando.subiendo.length;
  if (archivos.length > lugar) avisar(`Entran hasta 10 fotos por prenda; subo las primeras ${Math.max(lugar, 0)}.`, "error");
  const tanda = archivos.filter((f) => f.type.startsWith("image/")).slice(0, Math.max(lugar, 0));
  const yo = editando;
  await Promise.all(tanda.map(async (archivo) => {
    const s = { url: URL.createObjectURL(archivo), estado: "subiendo" };
    yo.subiendo.push(s); if (yo === editando) pintarFotos();
    try {
      const blob = await prepararFoto(archivo);
      const { clave } = await api("/api/fotos", { method: "POST", body: blob, headers: { "content-type": blob.type } });
      yo.subiendo.splice(yo.subiendo.indexOf(s), 1);
      yo.fotos.push(clave); sucio = true;
      URL.revokeObjectURL(s.url);
    } catch (e) {
      s.estado = "error"; avisar(e.message || "No se pudo subir una foto.", "error");
      setTimeout(() => { yo.subiendo.splice(yo.subiendo.indexOf(s), 1); if (yo === editando) pintarFotos(); }, 4000);
    }
    if (yo === editando) { pintarFotos(); pintarPrevia(); }
  }));
}

// ── talles y colores ──
function pintarTalles() {
  $("#talles").innerHTML = editando.talles.map((t, i) => {
    const e = t.stock === 0 ? ["cero", "Sin stock"] : t.stock <= 2 ? ["poco", "Quedan pocas"] : ["ok", "Disponible"];
    return `<tr>
      <td class="t">${esc(t.talle)}</td>
      <td><span class="estado ${e[0]}">${e[1]}</span></td>
      <td class="acc"><span class="stepper">
        <button type="button" data-i="${i}" data-d="-1" aria-label="Restar ${esc(t.talle)}">${icono("menos")}</button>
        <output class="num">${t.stock}</output>
        <button type="button" data-i="${i}" data-d="1" aria-label="Sumar ${esc(t.talle)}">${icono("mas")}</button>
      </span><button type="button" class="quitar-fila" data-i="${i}" data-quitar="1" aria-label="Quitar talle ${esc(t.talle)}">${icono("x")}</button></td>
    </tr>`;
  }).join("") || `<tr><td colspan="3" style="color:var(--tenue);font-size:var(--t-sm)">Elegí un grupo de talles arriba o agregá uno.</td></tr>`;
  $("#total-stock").textContent = editando.talles.reduce((a, t) => a + t.stock, 0);
  const preset = Object.entries(PRESETS).find(([, v]) => v.join() === editando.talles.map((t) => t.talle).join())?.[0];
  $$(".presets .chip").forEach((c) => c.setAttribute("aria-pressed", c.dataset.preset === preset));
  pintarPrevia();
}

function pintarColores() {
  $("#colores").innerHTML = editando.colores.map((c, i) =>
    `<span class="color" style="--c:${esc(c.hex)}"><i></i>${esc(c.nombre)}<button type="button" data-i="${i}" aria-label="Quitar ${esc(c.nombre)}">${icono("x")}</button></span>`
  ).join("") || `<span style="color:var(--tenue);font-size:var(--t-sm)">Si la prenda viene en varios colores, sumalos acá.</span>`;
}

// ── vista previa y checklist ──
function pintarPrevia() {
  if (!$("#previa-nombre")) return;
  const e = editando;
  const portada = e.fotos[0];
  $("#previa-foto").innerHTML = (portada ? `<img class="real" src="${fotoUrl(portada)}" alt="">` : `<img class="agua" src="/assets/marca/monograma.png" alt="">`) +
    `<div class="etiquetas">${e.nuevo ? '<span class="tag nuevo">Nuevo</span>' : ""}${e.sale ? '<span class="tag sale">Sale</span>' : ""}</div>`;
  $("#previa-nombre").textContent = e.nombre || "Nombre de la prenda";
  const final = e.sale && e.precioSale ? e.precioSale : e.precio;
  $("#previa-precio").innerHTML = e.sale && e.precioSale && e.precio
    ? `<span class="precio num">${pesos(e.precioSale)}</span><span class="tachado num">${pesos(e.precio)}</span>`
    : `<span class="precio num">${e.precio ? pesos(e.precio) : "$ —"}</span>`;
  const d = ajustes?.descuentoTransferencia;
  $("#previa-transf").innerHTML = d == null
    ? `Con transferencia: <span class="marcador">[% A CONFIRMAR]</span> <a href="#/datos" style="color:inherit">definilo</a>`
    : d > 0 && final ? `<b class="num">${pesos(Math.round(final * (1 - d / 100)))}</b> con transferencia (${d}% off)` : "";
  $("#previa-talles").innerHTML = e.talles.map((t) => `<span class="talle ${t.stock === 0 ? "cero" : ""}">${esc(t.talle)}</span>`).join("");

  const checks = [
    [e.fotos.length > 0, "Al menos una foto"],
    [!!e.nombre.trim(), "Nombre"],
    [!!e.precio, "Precio de lista"],
    [e.talles.some((t) => t.stock > 0), "Stock en algún talle"],
    [!e.sale || (e.precioSale && e.precioSale < e.precio), "Precio en sale menor al de lista"],
  ];
  $("#checklist").innerHTML = checks.map(([ok, t]) => `<li class="${ok ? "ok" : ""}">${icono(ok ? "check" : "circulo")}${t}</li>`).join("");
}

// ── guardar ──
async function guardar(publicar) {
  const e = editando;
  if (e.subiendo.some((s) => s.estado === "subiendo")) return avisar("Esperá a que terminen de subir las fotos.", "error");
  if (!e.nombre.trim()) { $("#nombre").focus(); return avisar("Poné un nombre para la prenda.", "error"); }
  if (!e.precio) { $("#precio").focus(); return avisar("Poné el precio de lista.", "error"); }
  if (publicar && !e.fotos.length) return avisar("Para publicarla sumá al menos una foto. Si no, guardala sin publicar.", "error");
  if (e.sale && !(e.precioSale && e.precioSale < e.precio)) { $("#psale").focus(); return avisar("El precio en sale tiene que ser menor al de lista.", "error"); }
  if (publicar && !e.talles.some((t) => t.stock > 0) &&
      !(await confirmar("¿Publicar sin stock?", "Todos los talles están en 0: se va a ver en la tienda como agotada.", "Publicar igual"))) return;

  const botones = [$("#publicar"), $("#guardar-pausada")];
  botones.forEach((b) => (b.disabled = true));
  const { subiendo, ...datos } = e;
  datos.publicada = publicar;
  // stock que se vio al abrir la prenda: si mientras tanto hubo ventas, el servidor las respeta
  const original = e.id ? catalogo.find((x) => x.id === e.id) : null;
  if (original) datos.tallesBase = original.talles;
  try {
    const p = await api(e.id ? `/api/productos/${e.id}` : "/api/productos", { method: e.id ? "PUT" : "POST", body: JSON.stringify(datos) });
    catalogo = e.id ? catalogo.map((x) => (x.id === p.id ? p : x)) : [p, ...catalogo];
    if (p.categoria && !ajustes.categorias.includes(p.categoria)) {
      ajustes.categorias.push(p.categoria);
      api("/api/ajustes", { method: "PUT", body: JSON.stringify(ajustes) }).then((a) => (ajustes = a)).catch(() => {});
    }
    sucio = false;
    avisar(publicar ? `Listo, “${p.nombre}” ya está en la tienda` : `“${p.nombre}” quedó guardada sin publicar`);
    location.hash = "#/prendas";
  } catch (err) { avisar(err.message, "error"); }
  finally { botones.forEach((b) => (b.disabled = false)); }
}
$("#publicar").addEventListener("click", () => guardar(true));
$("#guardar-pausada").addEventListener("click", () => guardar(false));

async function borrarPrenda() {
  if (!(await confirmar(`¿Borrar “${editando.nombre}”?`, "Se borra de la tienda junto con sus fotos. No se puede deshacer.", "Borrar"))) return;
  try {
    await api(`/api/productos/${editando.id}`, { method: "DELETE" });
    catalogo = catalogo.filter((p) => p.id !== editando.id);
    sucio = false;
    avisar("La prenda se borró");
    location.hash = "#/prendas";
  } catch (e) { avisar(e.message, "error"); }
}

// ───────── Vista: datos de la tienda ─────────
function vistaDatos() {
  document.body.dataset.vista = "datos";
  const a = structuredClone(ajustes);
  app.innerHTML = `
    <div class="cabecera">
      <div><h1>Datos de la <em>tienda</em></h1><p>Lo que ve tu clienta al pagar y cómo te contacta.</p></div>
    </div>
    <form class="ajustes-grid" id="form-datos">
      <div>
        <section class="bloque">
          <div class="bloque-tit"><span class="n">i.</span><h2>Cobro por transferencia</h2></div>
          <div class="campo">
            <label for="desc-t">Descuento por pagar con transferencia</label>
            <div class="sufijo" style="max-width:160px"><input class="input num" id="desc-t" inputmode="decimal" placeholder="Ej.: 15" value="${a.descuentoTransferencia ?? ""}"><span>%</span></div>
            <span class="ayuda">Dejalo vacío si todavía no lo definiste. Poné 0 si no hacés descuento.</span>
          </div>
          <div class="campo">
            <label for="horas">Plazo para pagar</label>
            <div class="sufijo" style="max-width:160px"><input class="input num" id="horas" inputmode="numeric" value="${a.cancelarSinPagoHoras ?? 48}"><span>horas</span></div>
            <span class="ayuda">Si en ese plazo no te llega el pago, el pedido se cancela solo y las prendas vuelven al stock. Poné 0 para cancelarlos siempre a mano.</span>
          </div>
          <div class="fila">
            <div class="campo"><label for="alias">Alias</label><input class="input" id="alias" maxlength="40" placeholder="Ej.: shika.indumentaria" value="${esc(a.banco.alias)}" autocomplete="off"></div>
            <div class="campo"><label for="cbu">CBU / CVU</label><input class="input num" id="cbu" inputmode="numeric" maxlength="22" placeholder="22 números" value="${esc(a.banco.cbu)}" autocomplete="off"></div>
          </div>
          <div class="fila">
            <div class="campo"><label for="titular">Titular de la cuenta</label><input class="input" id="titular" maxlength="80" value="${esc(a.banco.titular)}" autocomplete="off"></div>
            <div class="campo"><label for="entidad">Banco o billetera</label><input class="input" id="entidad" maxlength="60" placeholder="Ej.: Banco Nación, Mercado Pago, Ualá" value="${esc(a.banco.entidad)}" autocomplete="off"></div>
          </div>
        </section>

        <section class="bloque">
          <div class="bloque-tit"><span class="n">ii.</span><h2>Contacto</h2></div>
          <div class="fila">
            <div class="campo">
              <label for="wa">WhatsApp de la tienda</label>
              <input class="input num" id="wa" inputmode="tel" placeholder="Ej.: 5493434123456" value="${esc(a.whatsapp)}">
              <span class="ayuda">Con 549 + código de área, sin 0 ni 15. Acá llegan los comprobantes.</span>
            </div>
            <div class="campo">
              <label for="ig">Instagram</label>
              <div class="prefijo"><span>@</span><input class="input" id="ig" maxlength="40" value="${esc(a.instagram)}"></div>
            </div>
          </div>
        </section>

        <section class="bloque">
          <div class="bloque-tit"><span class="n">iii.</span><h2>Entregas</h2></div>
          <div class="campo">
            <label for="envios">Cómo hacés los envíos</label>
            <input class="input" id="envios" maxlength="200" placeholder="Ej.: Enviamos a todo el país por Correo Argentino" value="${esc(a.envios)}">
            <span class="ayuda">Se muestra en la tienda y al finalizar la compra. Vacío = “te pasamos el costo por WhatsApp”.</span>
          </div>
          <div class="campo">
            <label for="retiro">Retiro en persona</label>
            <input class="input" id="retiro" maxlength="200" placeholder="Ej.: Zona centro de Paraná, coordinamos día y hora" value="${esc(a.retiro)}">
            <span class="ayuda">Si lo dejás vacío, la opción de retirar no aparece.</span>
          </div>
        </section>

        <section class="bloque">
          <div class="bloque-tit"><span class="n">iv.</span><h2>Barra de avisos</h2><p>La franja de arriba de la tienda</p></div>
          <div class="campo">
            <label for="avisos">Texto</label>
            <input class="input" id="avisos" maxlength="160" placeholder="Ej.: Envíos a todo el país · Descuento pagando con transferencia" value="${esc(a.avisos)}">
            <span class="ayuda">Separá varios avisos con “·”. Vacío = no se muestra.</span>
          </div>
        </section>

        <section class="bloque">
          <div class="bloque-tit"><span class="n">v.</span><h2>Categorías</h2><p>El orden es el del menú</p></div>
          <div class="chips-editables" id="cats"></div>
          <div class="agregar-inline">
            <input class="input" id="cat-add" placeholder="Nueva categoría" maxlength="40">
            <button type="button" class="btn btn-borde btn-sm" id="cat-add-btn">${icono("mas")}Sumar</button>
          </div>
        </section>
      </div>

      <aside class="lateral">
        <div class="previa">
          <div class="titulo"><span class="versal">Así lo ve tu clienta al pagar</span></div>
          <div class="ejemplo-transf" id="ejemplo"></div>
        </div>
        <button class="btn btn-tinta" type="submit" style="width:100%">Guardar datos</button>
      </aside>
    </form>`;

  const pintarCats = () => {
    $("#cats").innerHTML = a.categorias.map((c, i) => `<span class="chip-ed">${esc(c)}<button type="button" data-i="${i}" aria-label="Quitar ${esc(c)}">${icono("x")}</button></span>`).join("");
  };
  const leer = () => {
    const v = $("#desc-t").value.trim().replace(",", ".");
    a.descuentoTransferencia = v === "" ? null : Number(v);
    a.banco = { alias: $("#alias").value.trim(), cbu: $("#cbu").value.replace(/\D/g, ""), titular: $("#titular").value.trim(), entidad: $("#entidad").value.trim() };
    a.whatsapp = $("#wa").value.replace(/\D/g, ""); a.instagram = $("#ig").value.trim().replace(/^@/, ""); a.avisos = $("#avisos").value.trim();
    a.envios = $("#envios").value.trim(); a.retiro = $("#retiro").value.trim();
    const h = $("#horas").value.trim(); a.cancelarSinPagoHoras = h === "" ? 48 : Number(h);
  };
  const ejemplo = () => {
    leer();
    const total = 42500, d = a.descuentoTransferencia;
    const falta = (t) => t || `<span class="marcador">[falta]</span>`;
    $("#ejemplo").innerHTML = `
      <div class="fila-dato"><span>Total de ejemplo</span><b class="num">${pesos(total)}</b></div>
      <div class="fila-dato"><span>Con transferencia</span><b class="num">${d == null || Number.isNaN(d) ? '<span class="marcador">[% A CONFIRMAR]</span>' : pesos(Math.round(total * (1 - d / 100)))}</b></div>
      <div class="fila-dato"><span>Alias</span><b>${falta(esc(a.banco.alias))}</b></div>
      <div class="fila-dato"><span>CBU / CVU</span><b class="num">${falta(esc(a.banco.cbu))}</b></div>
      <div class="fila-dato"><span>Titular</span><b>${falta(esc(a.banco.titular))}</b></div>
      <div class="fila-dato"><span>Comprobante a</span><b class="num">${a.whatsapp ? "WhatsApp +" + esc(a.whatsapp) : '<span class="marcador">[falta WhatsApp]</span>'}</b></div>`;
  };
  pintarCats(); ejemplo();
  $("#form-datos").addEventListener("input", ejemplo);
  $("#cats").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { a.categorias.splice(+b.dataset.i, 1); pintarCats(); } });
  const sumarCat = () => { const c = $("#cat-add").value.trim(); if (c && !a.categorias.includes(c)) { a.categorias.push(c); pintarCats(); } $("#cat-add").value = ""; $("#cat-add").focus(); };
  $("#cat-add-btn").addEventListener("click", sumarCat);
  $("#cat-add").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); sumarCat(); } });
  $("#form-datos").addEventListener("submit", async (e) => {
    e.preventDefault(); leer();
    const btn = $("button[type=submit]", e.target); btn.disabled = true; btn.textContent = "Guardando…";
    try { ajustes = await api("/api/ajustes", { method: "PUT", body: JSON.stringify(a) }); avisar("Datos guardados"); }
    catch (err) { avisar(err.message, "error"); }
    finally { btn.disabled = false; btn.textContent = "Guardar datos"; }
  });
}

// ───────── Vista: pedidos ─────────
const ESTADOS = {
  pendiente: ["Esperando pago", "poco"],
  pagado: ["Pagado", "ok"],
  enviado: ["Enviado", "ok"],
  entregado: ["Entregado", "ok"],
  cancelado: ["Cancelado", "cero"],
};
let pedidos = null;
let filtroPedidos = "pendiente";

const telWa = (t) => {
  let d = String(t || "").replace(/\D/g, "");
  if (d.startsWith("54")) return d;
  d = d.replace(/^0/, "");
  return "549" + d.replace(/^(\d{2,4})15/, "$1");
};

async function cargarPedidos() {
  pedidos = await api("/api/pedidos");
  const pend = pedidos.filter((p) => p.estado === "pendiente").length;
  $$('[data-sec="pedidos"]').forEach((a) => {
    a.querySelector(".cuenta")?.remove();
    if (pend) a.insertAdjacentHTML("beforeend", `<span class="cuenta num">${pend}</span>`);
  });
}

async function vistaPedidos() {
  document.body.dataset.vista = "pedidos";
  app.innerHTML = `<div class="cabecera"><div><h1>Tus <em>pedidos</em></h1><p>&nbsp;</p></div></div><div class="esqueleto" style="height:120px"></div><div class="esqueleto" style="height:120px;margin-top:12px"></div>`;
  try { await cargarPedidos(); } catch (e) { return avisar(e.message, "error"); }
  pintarPedidos();
}

function pintarPedidos() {
  if (!pedidos.length) {
    app.innerHTML = `
      <div class="cabecera"><div><h1>Tus <em>pedidos</em></h1></div></div>
      <div class="vacio"><img src="/assets/marca/monograma.png" alt=""><h2>Todavía no hay pedidos</h2>
      <div class="corazon"><svg viewBox="0 0 24 24"><use href="#i-corazon"/></svg></div>
      <p>Cuando alguien compre en la tienda, el pedido aparece acá como “esperando pago” hasta que te llegue el comprobante.</p>
      <a class="btn btn-borde" href="/" target="_blank" rel="noopener">Ver la tienda</a></div>`;
    return;
  }
  const filtros = [["pendiente", "Esperando pago"], ["pagado", "Pagados"], ["enviado", "Enviados"], ["entregado", "Entregados"], ["cancelado", "Cancelados"], ["todos", "Todos"]];
  const lista = pedidos.filter((p) => filtroPedidos === "todos" || p.estado === filtroPedidos);
  const porCobrar = pedidos.filter((p) => p.estado === "pendiente").reduce((a, p) => a + p.total, 0);
  app.innerHTML = `
    <div class="cabecera"><div><h1>Tus <em>pedidos</em></h1>
      <p class="num">${pedidos.length} en total${porCobrar ? ` · ${pesos(porCobrar)} por cobrar` : ""}</p></div></div>
    <div class="filtros">${filtros.map(([k, n]) => `<button class="chip" data-f="${k}" aria-pressed="${filtroPedidos === k}">${n} <b class="num">${k === "todos" ? pedidos.length : pedidos.filter((p) => p.estado === k).length}</b></button>`).join("")}</div>
    <div class="pedidos">${lista.length ? lista.map(tarjetaPedido).join("") : `<p class="sin-resultados">No hay pedidos en este estado.</p>`}</div>`;
  $$(".filtros .chip").forEach((c) => c.addEventListener("click", () => { filtroPedidos = c.dataset.f; pintarPedidos(); }));
  $$(".pedido select").forEach((sel) => sel.addEventListener("change", () => cambiarEstado(sel.dataset.n, sel.value, sel)));
}

function tarjetaPedido(p) {
  let [nombreEstado, clase] = ESTADOS[p.estado];
  if (p.cancelacionAutomatica && p.estado === "cancelado") nombreEstado = "Cancelado sin pago";
  const horas = ajustes?.cancelarSinPagoHoras ?? 48;
  let vence = "";
  if (p.estado === "pendiente" && horas) {
    const falta = (new Date(p.creado).getTime() + horas * 3600e3 - Date.now()) / 3600e3;
    vence = falta > 1 ? `se cancela en ${Math.floor(falta)} h` : "se cancela en menos de 1 h";
  }
  const fecha = new Date(p.creado).toLocaleString("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const unidades = p.items.reduce((a, i) => a + i.cantidad, 0);
  const msg = p.estado === "pendiente"
    ? `¡Hola ${p.cliente.nombre.split(" ")[0]}! Te escribo de Shika por tu pedido ${p.numero} de ${pesos(p.total)}.`
    : `¡Hola ${p.cliente.nombre.split(" ")[0]}! Te escribo de Shika por tu pedido ${p.numero}.`;
  return `
  <details class="pedido bloque">
    <summary>
      <div class="ped-num"><b>${esc(p.numero)}</b><span>${fecha}${vence ? ` · <em class="vence">${vence}</em>` : ""}</span></div>
      <div class="ped-cli"><b>${esc(p.cliente.nombre)}</b><span>${unidades} prenda${unidades === 1 ? "" : "s"} · ${p.entrega.tipo === "retiro" ? "Retira" : esc(p.entrega.ciudad)}</span></div>
      <b class="ped-total num">${pesos(p.total)}</b>
      <span class="estado ${clase}">${nombreEstado}</span>
    </summary>
    <div class="ped-detalle">
      <div>
        ${p.items.map((i) => `<div class="ped-item"><img src="${i.foto ? fotoUrl(i.foto) : "/assets/marca/monograma.png"}" alt=""><div><b>${esc(i.nombre)}</b><span>Talle ${esc(i.talle)}${i.color ? ` · ${esc(i.color)}` : ""} · ${i.cantidad} u. · ${pesos(i.precio)}</span></div></div>`).join("")}
        <div class="ped-cuentas">
          <span>Subtotal <b class="num">${pesos(p.subtotal)}</b></span>
          ${p.descuento ? `<span>Desc. transferencia ${p.descuentoPct}% <b class="num">−${pesos(p.descuento)}</b></span>` : ""}
          <span>Total <b class="num">${pesos(p.total)}</b></span>
        </div>
      </div>
      <div class="ped-datos">
        <span class="versal">Cliente</span>
        <p>${esc(p.cliente.nombre)}<br>${esc(p.cliente.telefono)}${p.cliente.email ? `<br>${esc(p.cliente.email)}` : ""}</p>
        <span class="versal">Entrega</span>
        <p>${p.entrega.tipo === "retiro" ? `Retiro en persona` : `${esc(p.entrega.direccion)}<br>${esc(p.entrega.ciudad)} (${esc(p.entrega.cp)}), ${esc(p.entrega.provincia)}`}</p>
        ${p.cliente.nota ? `<span class="versal">Nota</span><p>${esc(p.cliente.nota)}</p>` : ""}
        <div class="ped-acciones">
          <a class="btn btn-borde btn-sm" href="https://wa.me/${telWa(p.cliente.telefono)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${icono("externo")}Escribirle</a>
          <label class="ped-estado">Estado
            <select class="input" data-n="${esc(p.numero)}">${Object.entries(ESTADOS).map(([k, [n]]) => `<option value="${k}" ${k === p.estado ? "selected" : ""}>${n}</option>`).join("")}</select>
          </label>
        </div>
      </div>
    </div>
  </details>`;
}

async function cambiarEstado(numero, estado, sel) {
  const p = pedidos.find((x) => x.numero === numero);
  if (estado === "cancelado" && !(await confirmar(`¿Cancelar ${numero}?`, "Las prendas vuelven al stock de la tienda.", "Cancelar pedido"))) { sel.value = p.estado; return; }
  try {
    const nuevo = await api(`/api/pedidos/${numero}`, { method: "PATCH", body: JSON.stringify({ estado }) });
    pedidos = pedidos.map((x) => (x.numero === numero ? nuevo : x));
    if (estado === "cancelado" || p.estado === "cancelado") catalogo = await api("/api/productos");
    avisar(`${numero}: ${ESTADOS[estado][0].toLowerCase()}`);
    await cargarPedidos(); pintarPedidos();
  } catch (e) { sel.value = p.estado; avisar(e.message, "error"); }
}

// ───────── Vista: portada ─────────
function vistaPortada() {
  document.body.dataset.vista = "portada";
  const pt = { foto: "", titulo: "", bajada: "", ...(ajustes.portada || {}) };
  app.innerHTML = `
    <div class="cabecera"><div><h1>La <em>portada</em></h1><p>Lo primero que ve tu clienta cuando entra a la tienda.</p></div></div>
    <div class="ajustes-grid">
      <div>
        <section class="bloque">
          <div class="bloque-tit"><span class="n">i.</span><h2>Foto principal</h2><p>Horizontal, bien luminosa</p></div>
          <div class="portada-foto" id="portada-foto"></div>
          <input type="file" id="archivo-portada" accept="image/*" hidden>
          <div class="nota">${icono("info")}<span>Si no subís una foto, la portada arma sola un collage con tus prendas destacadas y nuevas.</span></div>
        </section>
        <section class="bloque">
          <div class="bloque-tit"><span class="n">ii.</span><h2>Textos</h2></div>
          <div class="campo">
            <label for="pt-titulo">Título</label>
            <input class="input" id="pt-titulo" maxlength="80" placeholder="Hecha para *moverte*" value="${esc(pt.titulo)}">
            <span class="ayuda">Poné entre asteriscos la palabra que querés en cursiva: Hecha para *moverte*.</span>
          </div>
          <div class="campo">
            <label for="pt-bajada">Bajada</label>
            <input class="input" id="pt-bajada" maxlength="160" placeholder="Ropa deportiva de Indumentaria Shika." value="${esc(pt.bajada)}">
          </div>
        </section>
      </div>
      <aside class="lateral">
        <div class="previa">
          <div class="titulo"><span class="versal">Vista previa</span></div>
          <div class="previa-portada" id="previa-portada"></div>
        </div>
        <button class="btn btn-tinta" id="guardar-portada" style="width:100%">Guardar portada</button>
        <a class="btn btn-borde" href="/" target="_blank" rel="noopener" style="width:100%">${icono("externo")}Ver la tienda</a>
      </aside>
    </div>`;

  const pintar = () => {
    $("#portada-foto").innerHTML = pt.foto
      ? `<div class="pf-img"><img src="${fotoUrl(pt.foto)}" alt=""><div class="pf-acc"><label for="archivo-portada" class="btn btn-borde btn-sm">Cambiar foto</label><button class="btn btn-peligro btn-sm" id="quitar-portada">Quitar</button></div></div>`
      : `<label class="subir fotos-vacio" for="archivo-portada">${icono("foto")}<span><b>Subí la foto de portada</b>Una foto horizontal de la colección o una modelo</span></label>`;
    $("#quitar-portada")?.addEventListener("click", () => { pt.foto = ""; pintar(); });
    const t = esc($("#pt-titulo").value || "Hecha para *moverte*").replace(/\*(.+?)\*/g, "<em>$1</em>");
    $("#previa-portada").innerHTML = `${pt.foto ? `<img src="${fotoUrl(pt.foto)}" alt="">` : `<img class="agua" src="/assets/marca/monograma.png" alt="">`}<div class="pp-txt ${pt.foto ? "sobre-foto" : ""}"><h3>${t}</h3><p>${esc($("#pt-bajada").value || "Ropa deportiva de Indumentaria Shika.")}</p></div>`;
  };
  pintar();
  $("#pt-titulo").addEventListener("input", pintar);
  $("#pt-bajada").addEventListener("input", pintar);
  $("#archivo-portada").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    $("#portada-foto").innerHTML = `<div class="esqueleto" style="aspect-ratio:16/9"></div>`;
    try {
      const blob = await prepararFoto(f, { recortar: false, max: 2200 });
      const { clave } = await api("/api/fotos", { method: "POST", body: blob, headers: { "content-type": blob.type } });
      pt.foto = clave;
    } catch (err) { avisar(err.message || "No se pudo subir la foto.", "error"); }
    pintar();
  });
  $("#guardar-portada").addEventListener("click", async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Guardando…";
    try {
      ajustes = await api("/api/ajustes", { method: "PUT", body: JSON.stringify({ ...ajustes, portada: { foto: pt.foto, titulo: $("#pt-titulo").value.trim(), bajada: $("#pt-bajada").value.trim() } }) });
      avisar("Portada guardada");
    } catch (err) { avisar(err.message, "error"); }
    finally { b.disabled = false; b.textContent = "Guardar portada"; }
  });
}

// ───────── Arranque ─────────
(async () => {
  if (!token) return cerrarSesion();
  try {
    const { ok } = await api("/api/login");
    ok ? entrar() : cerrarSesion();
  } catch { cerrarSesion(); }
})();
