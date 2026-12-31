// Ubicación de los ejemplares: campos de sala, estante y balda, y colocación leyendo códigos.
import { useId, useRef, useState } from "react";
import { api, Colocado, Ejemplar, Lugar, LUGAR_VACIO } from "../api";
import { Campo, Chip, Modal, useAccion, useDatos } from "../ui";

const CLAVE = "ultimoLugar";

/** Último sitio usado, para no repetirlo al catalogar una estantería. */
export function useLugar(): [Lugar, (l: Lugar) => void] {
  const [l, setL] = useState<Lugar>(() => { try { return { ...LUGAR_VACIO, ...JSON.parse(localStorage.getItem(CLAVE) ?? "{}") }; } catch { return LUGAR_VACIO; } });
  return [l, (n) => { setL(n); localStorage.setItem(CLAVE, JSON.stringify(n)); }];
}

export const hayLugar = (l: Lugar) => Boolean(l.sala.trim() || l.estante.trim() || l.balda.trim());

export function CamposLugar({ valor, poner, autoFocus = false }: { valor: Lugar; poner: (l: Lugar) => void; autoFocus?: boolean }) {
  const [sitios] = useDatos(api.sitios, []);
  const id = useId();
  // Sugiere lo ya usado: los estantes de esa sala y las baldas de ese estante.
  const opciones = {
    sala: sitios ?? [],
    estante: sitios?.filter((s) => !valor.sala || s.sala === valor.sala) ?? [],
    balda: sitios?.filter((s) => (!valor.sala || s.sala === valor.sala) && (!valor.estante || s.estante === valor.estante)) ?? [],
  };
  return (
    <div className="grid grid-cols-3 gap-4">
      {([["sala", "Sala"], ["estante", "Estante"], ["balda", "Balda"]] as const).map(([k, t], i) => (
        <Campo key={k} label={t}>
          <input className="campo" list={`${id}${k}`} autoFocus={autoFocus && i === 0} value={valor[k]} maxLength={40} onChange={(e) => poner({ ...valor, [k]: e.target.value })} />
          <datalist id={`${id}${k}`}>{[...new Set(opciones[k].map((s) => s[k]))].filter(Boolean).map((v) => <option key={v} value={v} />)}</datalist>
        </Campo>))}
    </div>);
}

/** Cambia el sitio de un ejemplar. */
export function MoverEjemplar({ ejemplar, onCerrar }: { ejemplar: Ejemplar; onCerrar: () => void }) {
  const [l, setL] = useState<Lugar>({ sala: ejemplar.sala, estante: ejemplar.estante, balda: ejemplar.balda });
  const accion = useAccion();
  return (
    <Modal titulo={`Ubicación de ${ejemplar.codigo}`} onCerrar={onCerrar} ancho="max-w-lg">
      <form onSubmit={async (e) => { e.preventDefault(); if (await accion(() => api.ubicar(ejemplar.id, l), "Ubicación guardada.")) onCerrar(); }}>
        <CamposLugar valor={l} poner={setL} autoFocus />
        <div className="flex justify-end gap-2 mt-5">
          <button type="button" className="btn-s" onClick={onCerrar}>Cancelar</button><button className="btn-p">Guardar</button>
        </div>
      </form>
    </Modal>);
}

/** Se elige el sitio y se leen los libros que hay en él. */
export function ColocarLibros({ onCerrar }: { onCerrar: () => void }) {
  const [l, setL] = useLugar();
  const [codigo, setCodigo] = useState("");
  const [hechos, setHechos] = useState<(Colocado & { n: number })[]>([]);
  const n = useRef(0);
  const accion = useAccion();
  const leer = async () => {
    const c = codigo.trim(); setCodigo("");
    if (c) await accion(async () => { const r = await api.colocar(c, l); setHechos((h) => [{ ...r, n: ++n.current }, ...h]); });
  };
  return (
    <Modal titulo="Colocar libros" onCerrar={onCerrar}>
      <p className="text-sm text-gray-600 mb-4">Indica una balda y lee la etiqueta o el ISBN de cada libro que hay en ella. Al pasar a otra balda, cambia el número y sigue leyendo.</p>
      <CamposLugar valor={l} poner={setL} />
      <Campo label="Libro" className="mt-4">
        <input className="campo text-lg" autoFocus value={codigo} disabled={!hayLugar(l)} placeholder={hayLugar(l) ? "Lee la etiqueta o el ISBN" : "Indica antes la ubicación"} aria-label="Código del libro"
          onChange={(e) => setCodigo(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); leer(); } }} />
      </Campo>
      <p className="text-sm text-gray-500 my-3" role="status">{hechos.length === 1 ? "1 libro colocado" : `${hechos.length} libros colocados`}</p>
      {hechos.length > 0 && (
        <ul className="panel divide-y divide-gray-200 text-sm max-h-72 overflow-y-auto">
          {hechos.map((h) => (
            <li key={h.n} className="flex items-center gap-3 px-3 py-2">
              <span className="font-mono text-xs text-gray-500">{h.codigo}</span>
              <span className="flex-1">{h.titulo}{h.antes && h.antes !== h.ahora && <span className="block text-xs text-gray-500">Antes: {h.antes}</span>}</span>
              <Chip color="verde">{h.ahora}</Chip>
            </li>))}
        </ul>)}
      <div className="flex justify-end mt-5"><button className="btn-p" onClick={onCerrar}>Terminar</button></div>
    </Modal>);
}
