import { useEffect, useRef, useState } from "react";
import { Barcode, X } from "lucide-react";
import { api, fecha, Lector, Prestamo } from "../api";
import { Lectura } from "../App";
import { puede } from "../store/auth";
import { useToast } from "../store/toast";
import { Cabecera, Campo, Chip, Modal, Recorte, useAccion, useDatos, Vacio } from "../ui";

const FILTROS = [["activos", "En curso"], ["vencidos", "Vencidos"], ["historial", "Historial"]];

export default function Prestamos({ lectura }: { lectura: Lectura | null }) {
  const gestionar = puede("prestamos.gestionar");
  const [filtro, setFiltro] = useState("activos");
  const [q, setQ] = useState("");
  const [datos, recargar] = useDatos(() => api.prestamos(filtro, q), [filtro, q], 200);
  const [lector, setLector] = useState<Lector | null>(null);
  const [cogido, setCogido] = useState("");
  const [devuelto, setDevuelto] = useState("");
  const [elegir, setElegir] = useState<Prestamo[]>([]);
  const [iguales, setIguales] = useState<string[]>([]);
  const refPrestar = useRef<HTMLInputElement>(null), refDevolver = useRef<HTMLInputElement>(null);
  const { avisar } = useToast();
  const accion = useAccion();

  const elegirLector = (l: Lector) => setLector(l);
  // Con el lector elegido, el cursor pasa al campo del libro.
  useEffect(() => { if (lector?.id) refPrestar.current?.focus(); }, [lector?.id]);
  /** Si lo leído es un carné, elige a ese lector para prestarle. */
  const esCarne = async (codigo: string) => {
    if (!puede("lectores.ver")) return false;
    const l = await api.lectorPorNumero(codigo).catch(() => null);
    if (!l) return false;
    if (l.activo) elegirLector(l); else avisar(`${l.nombre} ${l.apellidos} está inactivo y no puede llevarse libros.`, "aviso");
    return true;
  };

  const prestar = async (codigo: string) => {
    if (!lector || !codigo.trim()) return;
    setCogido(""); setIguales([]);
    if (await esCarne(codigo)) return;
    if (await accion(async () => {
      const libres = await api.ejemplaresLibres(codigo);
      if (libres.length > 1) { setIguales(libres); return; }
      const p = await api.prestar(lector.id!, codigo);
      avisar(`«${p.titulo}» prestado a ${p.lector} hasta el ${fecha(p.vence)}.`);
      setLector((l) => l && { ...l, prestados: l.prestados + 1 });
    })) recargar();
    refPrestar.current?.focus();
  };
  const cerrar = async (p: Prestamo) => {
    setElegir([]);
    await accion(async () => {
      const d = await api.devolver(p.id);
      avisar(`«${d.titulo}» devuelto por ${d.lector}.${d.vencido ? ` Vencía el ${fecha(d.vence)}.` : ""}${d.ubicacion ? ` Colócalo en ${d.ubicacion}.` : ""}`, d.vencido ? "aviso" : "ok");
      setLector((l) => l && l.id === d.lectorId ? { ...l, prestados: l.prestados - 1, vencidos: l.vencidos - (d.vencido ? 1 : 0) } : l);
    });
    recargar();
  };
  const devolver = async (codigo: string) => {
    if (!codigo.trim()) return;
    setDevuelto("");
    if (await esCarne(codigo)) return;
    await accion(async () => {
      const v = await api.buscarDevolucion(codigo);
      if (v.length === 1) await cerrar(v[0]); else setElegir(v);
    });
    refDevolver.current?.focus();
  };

  // Lectura con el cursor fuera de los campos: con lector elegido presta; sin él, devuelve.
  useEffect(() => { if (lectura && gestionar) { if (lector) prestar(lectura.codigo); else devolver(lectura.codigo); } }, [lectura]); // eslint-disable-line

  const alPulsar = (f: (c: string) => void) => (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") f(e.currentTarget.value); };
  return (
    <>
      <Cabecera titulo="Préstamos" />
      {gestionar && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
          <section className="panel p-5 space-y-3">
            <h2 className="text-lg font-semibold">Prestar</h2>
            {lector ? (
              <div className="flex items-center gap-3 bg-blue-50 rounded-lg px-3 py-2 text-sm">
                <span className="flex-1"><b>{lector.nombre} {lector.apellidos}</b> <span className="text-gray-600">{lector.numero} · {lector.prestados} en préstamo</span></span>
                {lector.vencidos > 0 && <Chip color="rojo">{lector.vencidos} sin devolver a tiempo</Chip>}
                <button aria-label="Cambiar de lector" title="Cambiar de lector" onClick={() => setLector(null)} className="p-1 text-gray-500 hover:text-gray-800"><X className="w-4 h-4" /></button>
              </div>
            ) : <BuscarLector onElegir={elegirLector} />}
            {lector && <Campo label="Libro"><Codigo refe={refPrestar} valor={cogido} poner={setCogido} onKeyDown={alPulsar(prestar)} /></Campo>}
          </section>
          <section className="panel p-5 space-y-3">
            <h2 className="text-lg font-semibold">Devolver</h2>
            <Campo label="Libro"><Codigo refe={refDevolver} valor={devuelto} poner={setDevuelto} onKeyDown={alPulsar(devolver)} /></Campo>
          </section>
        </div>)}

      <div className="flex gap-3 mb-4">
        <div className="flex gap-1 bg-gray-100 rounded-lg p-1" role="tablist">
          {FILTROS.map(([k, t]) => <button key={k} role="tab" aria-selected={filtro === k} onClick={() => setFiltro(k)}
            className={`px-3 py-1.5 rounded-md text-sm font-medium ${filtro === k ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-800"}`}>{t}</button>)}
        </div>
        <input className="campo flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por libro o lector" aria-label="Buscar préstamos" />
      </div>
      <div className="panel overflow-hidden">
        {datos && (datos.total === 0 ? <Vacio>{q ? "Ningún préstamo coincide con la búsqueda." : "No hay préstamos en esta lista."}</Vacio> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>Libro</th><th>Lector</th><th>Prestado</th><th>Vence</th>{filtro === "historial" ? <th>Devuelto</th> : gestionar && <th></th>}</tr></thead>
            <tbody>{datos.filas.map((p) => (
              <tr key={p.id}>
                <td>{p.titulo} <span className="tabular-nums text-xs text-gray-500">{p.codigo}</span></td>
                <td>{p.lector} <span className="text-xs text-gray-500">{p.numero}</span></td>
                <td>{fecha(p.fecha)}</td>
                <td>{p.vencido ? <Chip color="rojo">{fecha(p.vence)}</Chip> : fecha(p.vence)}{p.renovaciones > 0 && <span className="block text-xs text-gray-500">{p.renovaciones === 1 ? "1 renovación" : `${p.renovaciones} renovaciones`}</span>}</td>
                {filtro === "historial" ? <td>{fecha(p.devuelto)}</td> : gestionar && (
                  <td><div className="flex gap-1.5 justify-end">
                    <button className="btn-m" onClick={() => accion(async () => { const r = await api.renovar(p.id); avisar(`Renovado hasta el ${fecha(r.vence)}.`); }).then(recargar)}>Renovar</button>
                    <button className="btn-m" onClick={() => cerrar(p)}>Devolver</button>
                  </div></td>)}
              </tr>))}</tbody>
          </table></div>))}
        {datos && <Recorte mostradas={datos.filas.length} total={datos.total} />}
      </div>

      {iguales.length > 0 && (
        <Modal titulo="¿Qué ejemplar se lleva?" onCerrar={() => setIguales([])} ancho="max-w-lg">
          <p className="text-sm text-gray-600 mb-3">Hay {iguales.length} iguales libres. Lee la etiqueta del que se lleva o elígelo por su código.</p>
          <input className="campo mb-3" autoFocus placeholder="Lee la etiqueta (E000001)" aria-label="Etiqueta del ejemplar" onKeyDown={alPulsar(prestar)} />
          <ul className="flex flex-wrap gap-2">{iguales.map((c) => <li key={c}><button className="btn-s tabular-nums" onClick={() => prestar(c)}>{c}</button></li>)}</ul>
        </Modal>)}
      {elegir.length > 0 && (
        <Modal titulo="¿Quién lo devuelve?" onCerrar={() => setElegir([])} ancho="max-w-lg">
          <p className="text-sm text-gray-600 mb-3">Varios lectores tienen «{elegir[0].titulo}».</p>
          <ul className="panel divide-y divide-gray-200">{elegir.map((p) => (
            <li key={p.id}><button className="w-full text-left px-3 py-2.5 text-sm hover:bg-gray-100" onClick={() => cerrar(p)}>
              <b>{p.lector}</b> <span className="text-gray-500">{p.numero} · {p.codigo} · desde el {fecha(p.fecha)}</span></button></li>))}</ul>
        </Modal>)}
    </>
  );
}

function Codigo({ refe, valor, poner, onKeyDown }: { refe: React.RefObject<HTMLInputElement>; valor: string; poner: (s: string) => void; onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void }) {
  return (
    <span className="relative block">
      <Barcode className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
      <input ref={refe} className="campo pl-9" value={valor} onChange={(e) => poner(e.target.value)} onKeyDown={onKeyDown} placeholder="Lee la etiqueta o el ISBN del libro" />
    </span>);
}

function BuscarLector({ onElegir }: { onElegir: (l: Lector) => void }) {
  const [q, setQ] = useState("");
  const [r] = useDatos<{ filas: Lector[]; total: number } | null>(() => (q.trim() ? api.lectores(q, true) : Promise.resolve(null)), [q], 150);
  const accion = useAccion();
  // Consulta al momento, para que funcione también con un carné leído con el lector.
  const intro = () => accion(async () => {
    const { filas } = await api.lectores(q, true);
    const uno = filas.find((l) => l.numero.toLowerCase() === q.trim().toLowerCase()) ?? (filas.length === 1 ? filas[0] : null);
    if (uno) onElegir(uno); else throw filas.length ? "Hay varios lectores: elige uno de la lista." : "Ningún lector activo coincide.";
  });
  return (
    <div>
      <Campo label="Lector"><input className="campo" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Lee el carné o escribe el nombre"
        onKeyDown={(e) => { if (e.key === "Enter" && q.trim()) intro(); }} /></Campo>
      {r && q.trim() && (
        <ul className="panel mt-1 max-h-52 overflow-y-auto divide-y divide-gray-200">
          {r.filas.length === 0 && <li className="px-3 py-2 text-sm text-gray-500">Ningún lector activo coincide.</li>}
          {r.filas.slice(0, 20).map((l) => (
            <li key={l.id}><button className="w-full text-left px-3 py-2 text-sm hover:bg-gray-100" onClick={() => onElegir(l)}>
              <b>{l.apellidos ? `${l.apellidos}, ${l.nombre}` : l.nombre}</b> <span className="text-gray-500">{l.numero}</span></button></li>))}
        </ul>)}
    </div>);
}
