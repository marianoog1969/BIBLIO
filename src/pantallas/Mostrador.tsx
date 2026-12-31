// Mostrador.tsx — un solo campo para prestar y devolver, con lo pendiente al lado.
// Carné: elige al lector. Libro: se presta al lector elegido o, si no hay ninguno, se devuelve.
import { ReactNode, useEffect, useRef, useState } from "react";
import { Check, ScanBarcode, Undo2 } from "lucide-react";
import { api, Config, fecha, Lector, Pagina, Prestamo } from "../api";
import { Lectura, Pantalla } from "../App";
import { puede } from "../store/auth";
import { Buscador, Modal, useDatos } from "../ui";

const MAX = 6; // préstamos que se enseñan en cada lista
const VACIA: Pagina<Prestamo> = { filas: [], total: 0 };
/** Días desde hoy hasta la fecha; negativo si ya ha pasado. */
const faltan = (vence: string) => Math.round((new Date(`${vence}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000);
const dias = (n: number) => (n === 1 ? "1 día" : `${n} días`);
const libros = (n: number) => (n === 1 ? "1 libro" : `${n} libros`);
const plazo = (n: number) => (n < 0 ? `${dias(-n)} de retraso` : n === 0 ? "Hoy" : n === 1 ? "Mañana" : `En ${dias(n)}`);
const esLibro = (t: string) => /^E\d+$/i.test(t) || (/^[\d\s-]+X?$/i.test(t) && t.replace(/[\s-]/g, "").length >= 10);
const nombre = (l: Lector) => `${l.nombre} ${l.apellidos}`.trim();

interface Aviso { tipo: "ok" | "error" | "aviso"; texto: string }

export default function Mostrador({ lectura, ir }: { lectura: Lectura | null; ir: (p: Pantalla) => void }) {
  const gestionar = puede("prestamos.gestionar"), verLectores = puede("lectores.ver");
  const [q, setQ] = useState("");
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [lector, setLector] = useState<Lector | null>(null);
  const actual = useRef<Lector | null>(null); // al día aunque se lean códigos muy seguidos
  const [ahora, setAhora] = useState<number[]>([]); // préstamos hechos en esta visita
  const [devueltos, setDevueltos] = useState<Prestamo[]>([]);
  const [iguales, setIguales] = useState<string[]>([]);
  const [elegir, setElegir] = useState<Prestamo[]>([]);
  const [n, setN] = useState(0);
  const campo = useRef<HTMLInputElement>(null);
  const cola = useRef<Promise<void>>(Promise.resolve());

  const [vencidos] = useDatos(() => api.prestamos("vencidos"), [n]);
  const [proximos] = useDatos(() => api.prestamos("proximos"), [n]);
  const [norma] = useDatos<Config>(api.config, []);
  const [resumen] = useDatos(api.resumen, []);
  const [suyos] = useDatos<Pagina<Prestamo>>(() => (lector ? api.prestamos("activos", "", lector.id) : Promise.resolve(VACIA)), [lector?.id, n]);
  const [busca] = useDatos<Pagina<Lector> | null>(() => (gestionar && verLectores && q.trim() && !esLibro(q.trim()) ? api.lectores(q, true) : Promise.resolve(null)), [q], 150);

  const enfocar = () => campo.current?.focus();
  const poner = (l: Lector | null) => { actual.current = l; setLector(l); setAhora([]); setDevueltos([]); setQ(""); enfocar(); };
  const elegirLector = (l: Lector) => {
    if (!l.activo) { setAviso({ tipo: "aviso", texto: `${nombre(l)} está inactivo y no puede llevarse libros.` }); return; }
    setAviso(null); poner(l);
  };
  const intentar = async (f: () => Promise<void>) => { try { await f(); } catch (e) { setAviso({ tipo: "error", texto: String(e) }); } };

  const cerrar = async (p: Prestamo) => {
    setElegir([]);
    await intentar(async () => {
      const d = await api.devolver(p.id);
      setAviso({ tipo: d.vencido ? "aviso" : "ok", texto: `«${d.titulo}» devuelto por ${d.lector}.${d.vencido ? ` Vencía el ${fecha(d.vence)}.` : ""}${d.ubicacion ? ` Colócalo en ${d.ubicacion}.` : ""}` });
      setDevueltos((v) => [d, ...v]);
    });
    setN((x) => x + 1); enfocar();
  };
  const renovar = (p: Prestamo) => intentar(async () => {
    const r = await api.renovar(p.id);
    setAviso({ tipo: "ok", texto: `«${r.titulo}» renovado hasta el ${fecha(r.vence)}.` }); setN((x) => x + 1); enfocar();
  });

  const atender = (texto: string) => intentar(async () => {
    const t = texto.trim();
    if (!t) return;
    setQ(""); setIguales([]);
    const carne = verLectores ? await api.lectorPorNumero(t) : null;
    if (carne) { elegirLector(carne); return; }
    if (esLibro(t)) {
      const l = actual.current;
      if (!l) {
        const v = await api.buscarDevolucion(t);
        if (v.length === 1) await cerrar(v[0]); else setElegir(v);
        return;
      }
      const libres = await api.ejemplaresLibres(t);
      if (libres.length > 1) { setIguales(libres); return; }
      const p = await api.prestar(l.id!, t);
      setAviso({ tipo: "ok", texto: `«${p.titulo}» prestado a ${p.lector} hasta el ${fecha(p.vence)}.` });
      setAhora((v) => [p.id, ...v]); setN((x) => x + 1); enfocar();
      return;
    }
    const { filas } = verLectores ? await api.lectores(t, true) : { filas: [] };
    if (filas.length === 1) elegirLector(filas[0]);
    else { if (filas.length) setQ(t); throw filas.length ? "Hay varios lectores: elige uno de la lista." : `Ningún lector ni libro coincide con «${t}».`; }
  });
  // De uno en uno: el lector de códigos puede leer el siguiente antes de acabar con el anterior.
  const leer = (t: string) => { cola.current = cola.current.then(() => atender(t)); };
  useEffect(() => { if (lectura && gestionar) leer(lectura.codigo); }, [lectura]); // eslint-disable-line

  const alPulsar = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") leer(e.currentTarget.value); };
  const filas = suyos?.filas.filter((p) => p.lectorId === lector?.id) ?? [];
  const nuevos = filas.filter((p) => ahora.includes(p.id)), previos = filas.filter((p) => !ahora.includes(p.id));
  const quedan = norma ? Math.max(0, norma.maxPrestamos - filas.length) : null;
  const situacion = norma?.bloquearVencidos && filas.some((p) => p.vencido) ? "Tiene libros vencidos: debe devolverlos antes de llevarse otros."
    : quedan === null ? "" : quedan === 0 ? `Ya tiene ${libros(norma!.maxPrestamos)}, el máximo permitido.`
    : `Puede llevarse ${libros(quedan)} más.`;
  const tono = { ok: "text-emerald-800 bg-emerald-50", error: "text-red-800 bg-red-50", aviso: "text-amber-800 bg-amber-50" };

  return (
    <>
      <h1 className="sr-only">Mostrador</h1>
      {gestionar && (
        <div className="mb-7">
          <div className="relative">
          <Buscador destacado refe={campo} icono={ScanBarcode} autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={alPulsar} aria-label="Carné, libro o nombre"
            placeholder={lector ? "Lee los libros que se lleva" : "Lee un carné o un libro, o escribe un nombre"} nota={lector ? "Prestando" : "Listo para leer"} />
          {busca && q.trim() && busca.filas.length > 0 && (
            <ul className="absolute z-30 top-full inset-x-0 mt-2 bg-white border border-gray-200 rounded-2xl shadow-xl max-h-80 overflow-y-auto p-2">
              {busca.filas.slice(0, 20).map((l) => (
                <li key={l.id}><button className="w-full flex items-center gap-3 text-left px-4 py-2.5 rounded-xl hover:bg-gray-100" onClick={() => elegirLector(l)}>
                  <span className="flex-1 font-semibold">{l.apellidos ? `${l.apellidos}, ${l.nombre}` : l.nombre}</span><span className="text-sm text-gray-500">{l.numero}</span></button></li>))}
            </ul>)}
          </div>
          {aviso && <p role="status" className={`mt-3 px-5 py-3 rounded-xl font-medium ${tono[aviso.tipo]}`}>{aviso.texto}</p>}
        </div>)}

      <div className={gestionar ? "grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-x-11 gap-y-8 items-start" : ""}>
        {gestionar && <section aria-label="Atención">
          {lector ? <>
            <div className="rounded-2xl bg-marca-600 text-white px-6 py-5 flex items-center gap-4 mb-7">
              <div className="flex-1 min-w-0">
                <h2 className="text-[1.625rem] leading-tight font-semibold">{nombre(lector)}</h2>
                <p className="text-white/90">Carné {lector.numero}. {situacion}</p>
              </div>
              <button className="btn bg-white text-marca-700 hover:bg-marca-50 dark:!bg-white dark:!text-marca-700" onClick={() => { setAviso(null); poner(null); }}>Terminar</button>
            </div>
            {nuevos.length > 0 && <Grupo titulo="Se lleva ahora">{nuevos.map((p) => (
              <Fila key={p.id} p={p} icono={<Check className="w-5 h-5 text-marca-600" />} detalle={p.codigo}><span className="text-right mr-1">Hasta el {fecha(p.vence)}</span><button className="btn-m" onClick={() => cerrar(p)}>Devolver</button></Fila>))}</Grupo>}
            {previos.length > 0 && <Grupo titulo="Ya tenía">{previos.map((p) => (
              <Fila key={p.id} p={p} detalle={p.codigo}>
                <span className={`text-right mr-1 ${p.vencido ? "text-red-700 font-semibold" : ""}`}>{plazo(faltan(p.vence))}<span className="block text-gray-500 font-normal">{fecha(p.vence)}</span></span>
                <button className="btn-m" onClick={() => renovar(p)}>Renovar</button><button className="btn-m" onClick={() => cerrar(p)}>Devolver</button>
              </Fila>))}</Grupo>}
            {filas.length === 0 && suyos && <p className="text-gray-500">No tiene ningún libro. Lee los que se lleva.</p>}
          </> : (
            <div className="rounded-2xl bg-gray-100 px-6 py-5 mb-7 space-y-1.5">
              <p><b>Para prestar,</b> lee el carné del lector y después los libros.</p>
              <p><b>Para devolver,</b> lee el libro.</p>
              {resumen?.libros === 0 && puede("libros.editar") && <p className="pt-2">Todavía no hay libros. <button className="font-semibold text-marca-700 underline" onClick={() => ir("libros")}>Añade el primero</button></p>}
            </div>)}
          {devueltos.length > 0 && <Grupo titulo="Devueltos ahora">{devueltos.map((p) => (
            <Fila key={p.id} p={p} icono={<Undo2 className="w-5 h-5 text-marca-600" />} detalle={`${p.codigo}, de ${p.lector}`}><span className="text-right">{p.ubicacion || "Sin ubicar"}</span></Fila>))}</Grupo>}
        </section>}
        <section aria-label="Pendientes" className={gestionar ? "" : "max-w-2xl"}>
          {([["Vencidos", vencidos, "Ningún préstamo fuera de plazo."], ["Vencen en los próximos 7 días", proximos, "Ninguna devolución prevista."]] as const).map(([t, d, vacio]) => d && (
            <Grupo key={t} titulo={t} total={d.total}>
              {d.total === 0 && <li className="py-3 text-gray-500">{vacio}</li>}
              {d.filas.slice(0, MAX).map((p) => (
                <Fila key={p.id} p={p} detalle={p.lector} onClick={gestionar && verLectores ? () => leer(p.numero) : undefined}>
                  <span className={`font-semibold ${p.vencido ? "text-red-700" : ""}`}>{plazo(faltan(p.vence))}</span></Fila>))}
              {d.total > MAX && <li className="py-3"><button className="font-semibold text-marca-700 hover:underline" onClick={() => ir("prestamos")}>Ver los {d.total}</button></li>}
            </Grupo>))}
        </section>
      </div>

      {iguales.length > 0 && (
        <Modal titulo="¿Qué ejemplar se lleva?" onCerrar={() => { setIguales([]); enfocar(); }} ancho="max-w-lg">
          <p className="text-sm text-gray-600 mb-3">Hay {iguales.length} iguales libres. Lee la etiqueta del que se lleva o elígelo por su código.</p>
          <input className="campo mb-3" autoFocus placeholder="Lee la etiqueta (E000001)" aria-label="Etiqueta del ejemplar" onKeyDown={alPulsar} />
          <ul className="flex flex-wrap gap-2">{iguales.map((c) => <li key={c}><button className="btn-s" onClick={() => leer(c)}>{c}</button></li>)}</ul>
        </Modal>)}
      {elegir.length > 0 && (
        <Modal titulo="¿Quién lo devuelve?" onCerrar={() => { setElegir([]); enfocar(); }} ancho="max-w-lg">
          <p className="text-sm text-gray-600 mb-3">Varios lectores tienen «{elegir[0].titulo}».</p>
          <ul className="panel divide-y divide-gray-200 overflow-hidden">{elegir.map((p) => (
            <li key={p.id}><button className="w-full text-left px-4 py-3 text-sm hover:bg-gray-100" onClick={() => cerrar(p)}>
              <b>{p.lector}</b><span className="block text-gray-500">{p.codigo}, desde el {fecha(p.fecha)}</span></button></li>))}</ul>
        </Modal>)}
    </>
  );
}

function Grupo({ titulo, total = 0, children }: { titulo: string; total?: number; children: ReactNode }) {
  return <div className="mb-7"><h2 className="text-lg font-semibold mb-1">{titulo}{total > 0 && <span className="ml-2 text-sm font-medium text-gray-500">{total}</span>}</h2><ul className="text-sm divide-y divide-gray-200 border-b border-gray-200">{children}</ul></div>;
}

function Fila({ p, detalle, icono, onClick, children }: { p: Prestamo; detalle: string; icono?: ReactNode; onClick?: () => void; children: ReactNode }) {
  const texto = <><span className="block font-semibold">{p.titulo}</span><span className="block text-gray-500">{detalle}</span></>;
  return (
    <li className="flex items-center gap-3 py-3">
      {icono}
      {onClick ? <button className="flex-1 min-w-0 text-left hover:underline" title="Atender a este lector" onClick={onClick}>{texto}</button> : <span className="flex-1 min-w-0">{texto}</span>}
      {children}
    </li>);
}
