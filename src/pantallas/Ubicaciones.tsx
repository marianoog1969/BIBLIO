// Lista de salas, estantes y baldas entre las que se elige la ubicación de los libros.
import { useState } from "react";
import { Pencil, Trash2, X } from "lucide-react";
import { api, Sitio } from "../api";
import { useConfirm } from "../store/confirm";
import { Cabecera, Campo, Modal, useAccion, useDatos, Vacio } from "../ui";

interface Nombre { sala: string; estante: string | null }
const agrupar = (v: Sitio[], k: "sala" | "estante") => { const m = new Map<string, Sitio[]>(); v.forEach((s) => m.set(s[k], [...(m.get(s[k]) ?? []), s])); return [...m]; };
const suma = (v: Sitio[]) => v.reduce((n, s) => n + s.ejemplares, 0);
const cuenta = (n: number) => (n === 1 ? "1 ejemplar" : `${n} ejemplares`);

export default function Ubicaciones() {
  const [sitios, recargar] = useDatos(api.sitios, []);
  const [f, setF] = useState({ sala: "", estantes: "", baldas: "" });
  const [nombre, setNombre] = useState<Nombre | null>(null);
  const { confirmar } = useConfirm();
  const accion = useAccion();

  const borrar = async (que: string, sala: string, estante: string | null, balda: string | null) => {
    if (await confirmar(`¿Eliminar ${que}?`) && await accion(() => api.borrarUbicacion(sala, estante, balda), "Ubicación eliminada.")) recargar();
  };
  const icono = "p-1 rounded text-gray-500 hover:text-gray-800 hover:bg-gray-200";
  return (
    <>
      <Cabecera titulo="Ubicaciones" />
      <form className="panel p-5 mb-6" onSubmit={async (e) => {
        e.preventDefault();
        if (await accion(() => api.crearUbicaciones(f.sala, f.estantes, f.baldas), "Ubicaciones creadas.")) { setF((a) => ({ ...a, estantes: "" })); recargar(); }
      }}>
        <h2 className="text-lg font-semibold mb-3">Añadir estantes y baldas</h2>
        <div className="grid grid-cols-[2fr_2fr_2fr_auto] gap-4 items-end">
          <Campo label="Sala"><input className="campo" required maxLength={40} list="salas" value={f.sala} onChange={(e) => setF({ ...f, sala: e.target.value })} placeholder="A" /></Campo>
          <Campo label="Estantes"><input className="campo" value={f.estantes} onChange={(e) => setF({ ...f, estantes: e.target.value })} placeholder="1-6" /></Campo>
          <Campo label="Baldas de cada estante"><input className="campo" value={f.baldas} onChange={(e) => setF({ ...f, baldas: e.target.value })} placeholder="1-5" /></Campo>
          <button className="btn-p">Añadir</button>
        </div>
        <datalist id="salas">{agrupar(sitios ?? [], "sala").map(([s]) => <option key={s} value={s} />)}</datalist>
        <p className="text-sm text-gray-500 mt-3">Con «1-6» se crean del 1 al 6. También valen nombres separados por comas, como «Norte, Sur».</p>
      </form>

      {sitios?.length === 0 && <div className="panel"><Vacio>Todavía no hay ubicaciones. Añade la primera sala con sus estantes y baldas.</Vacio></div>}
      {agrupar(sitios ?? [], "sala").map(([sala, enSala]) => (
        <section key={sala} className="panel mb-4 overflow-hidden" aria-label={`Sala ${sala}`}>
          <header className="flex items-center gap-2 px-4 py-3 border-b border-gray-200">
            <h2 className="text-lg font-semibold">Sala {sala}</h2><span className="text-sm text-gray-500 mr-auto">{cuenta(suma(enSala))}</span>
            <button className={icono} title="Cambiar nombre" aria-label={`Cambiar nombre de la sala ${sala}`} onClick={() => setNombre({ sala, estante: null })}><Pencil className="w-4 h-4" /></button>
            <button className={icono} title="Eliminar sala" aria-label={`Eliminar la sala ${sala}`} onClick={() => borrar(`la sala ${sala} con todos sus estantes`, sala, null, null)}><Trash2 className="w-4 h-4" /></button>
          </header>
          <ul className="divide-y divide-gray-200">
            {agrupar(enSala, "estante").filter(([e]) => e).map(([estante, baldas]) => (
              <li key={estante} className="flex items-center gap-3 px-4 py-2 text-sm">
                <span className="w-40 shrink-0 font-medium">Estante {estante}</span>
                <span className="flex flex-wrap gap-1.5 flex-1">
                  {baldas.filter((b) => b.balda).map((b) => (
                    <span key={b.balda} className="inline-flex items-center gap-1 bg-gray-100 rounded-md pl-2.5 pr-0.5 py-0.5" title={cuenta(b.ejemplares)}>
                      Balda {b.balda} <span className="text-gray-500 tabular-nums">({b.ejemplares})</span>
                      <button className={icono} aria-label={`Eliminar la balda ${b.balda} del estante ${estante}`} onClick={() => borrar(`la balda ${b.balda} del estante ${estante}`, sala, estante, b.balda)}><X className="w-3 h-3" /></button>
                    </span>))}
                </span>
                <button className={icono} title="Cambiar nombre" aria-label={`Cambiar nombre del estante ${estante}`} onClick={() => setNombre({ sala, estante })}><Pencil className="w-4 h-4" /></button>
                <button className={icono} title="Eliminar estante" aria-label={`Eliminar el estante ${estante}`} onClick={() => borrar(`el estante ${estante} con sus baldas`, sala, estante, null)}><Trash2 className="w-4 h-4" /></button>
              </li>))}
          </ul>
        </section>))}
      {nombre && <CambiarNombre que={nombre} onCerrar={(ok) => { setNombre(null); if (ok) recargar(); }} />}
    </>
  );
}

function CambiarNombre({ que, onCerrar }: { que: Nombre; onCerrar: (ok: boolean) => void }) {
  const [t, setT] = useState(que.estante ?? que.sala);
  const accion = useAccion();
  return (
    <Modal titulo={que.estante === null ? `Cambiar nombre de la sala ${que.sala}` : `Cambiar nombre del estante ${que.estante}`} onCerrar={() => onCerrar(false)} ancho="max-w-md">
      <form onSubmit={async (e) => { e.preventDefault(); if (await accion(() => api.renombrarUbicacion(que.sala, que.estante, t), "Nombre cambiado.")) onCerrar(true); }}>
        <Campo label="Nombre nuevo"><input className="campo" autoFocus required maxLength={40} value={t} onChange={(e) => setT(e.target.value)} /></Campo>
        <p className="text-sm text-gray-500 mt-2">Los libros que ya están ahí cambian con él.</p>
        <div className="flex justify-end gap-2 mt-5"><button type="button" className="btn-s" onClick={() => onCerrar(false)}>Cancelar</button><button className="btn-p">Guardar</button></div>
      </form>
    </Modal>);
}
