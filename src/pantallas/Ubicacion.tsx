// Ubicación de los ejemplares: campos de sala, estante y balda, y colocación leyendo códigos.
import { useEffect, useRef, useState } from "react";
import { api, Colocado, Ejemplar, Lugar, LUGAR_VACIO, Sitio } from "../api";
import { Campo, Chip, Modal, useAccion, useDatos } from "../ui";

const CLAVE = "ultimoLugar";

/** Último sitio usado, para no repetirlo al catalogar una estantería. */
export function useLugar(): [Lugar, (l: Lugar) => void] {
  const [l, setL] = useState<Lugar>(() => { try { return { ...LUGAR_VACIO, ...JSON.parse(localStorage.getItem(CLAVE) ?? "{}") }; } catch { return LUGAR_VACIO; } });
  return [l, (n) => { setL(n); localStorage.setItem(CLAVE, JSON.stringify(n)); }];
}

export const hayLugar = (l: Lugar) => Boolean(l.sala || l.estante || l.balda);
const mismo = (a: Lugar, b: Lugar) => a.sala === b.sala && a.estante === b.estante && a.balda === b.balda;
/** Sin ubicar, o una ubicación completa de la lista. */
export const lugarValido = (l: Lugar, sitios: Sitio[] | null) => !hayLugar(l) || Boolean(sitios?.some((s) => mismo(s, l)));
export const useSitios = () => useDatos(api.sitios, [])[0];
const unicos = (v: string[]) => [...new Set(v)];

/** Tres listas encadenadas: los estantes son los de la sala elegida, y las baldas, las de ese estante. */
export function CamposLugar({ valor, poner, sitios, autoFocus = false }: { valor: Lugar; poner: (l: Lugar) => void; sitios: Sitio[] | null; autoFocus?: boolean }) {
  // La ubicación recordada puede haberse eliminado o cambiado de nombre.
  const perdida = sitios !== null && hayLugar(valor) && !sitios.some((s) => s.sala === valor.sala && (!valor.estante || s.estante === valor.estante) && (!valor.balda || s.balda === valor.balda));
  useEffect(() => { if (perdida) poner(LUGAR_VACIO); }, [perdida]); // eslint-disable-line
  if (!sitios) return null;
  if (sitios.length === 0) return <p className="text-sm text-gray-600">Para elegir sala, estante y balda, créalos antes en <b>Ajustes</b>, <b>Ubicaciones</b>.</p>;

  const estantesDe = (sala: string) => unicos(sitios.filter((s) => s.sala === sala).map((s) => s.estante));
  const baldasDe = (sala: string, estante: string) => unicos(sitios.filter((s) => s.sala === sala && s.estante === estante).map((s) => s.balda));
  // Si en el nivel siguiente solo hay una opción, se elige sola.
  const conEstante = (sala: string, estante: string): Lugar => { const b = baldasDe(sala, estante); return { sala, estante, balda: b.length === 1 ? b[0] : "" }; };
  const conSala = (sala: string): Lugar => { const e = estantesDe(sala); return sala && e.length === 1 ? conEstante(sala, e[0]) : { sala, estante: "", balda: "" }; };

  const lista = (t: string, v: string, opciones: string[], cambiar: (v: string) => void, foco = false) => (
    <Campo label={t}>
      <select className="campo" autoFocus={foco} value={v} disabled={opciones.every((o) => !o)} onChange={(e) => cambiar(e.target.value)}>
        <option value="">{t === "Sala" ? "Sin ubicar" : opciones.every((o) => !o) ? "—" : opciones.includes("") ? "Ninguno" : "Elige…"}</option>
        {opciones.filter(Boolean).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </Campo>);
  return (
    <div className="grid grid-cols-3 gap-4">
      {lista("Sala", valor.sala, unicos(sitios.map((s) => s.sala)), (v) => poner(conSala(v)), autoFocus)}
      {lista("Estante", valor.estante, valor.sala ? estantesDe(valor.sala) : [], (v) => poner(conEstante(valor.sala, v)))}
      {lista("Balda", valor.balda, valor.sala ? baldasDe(valor.sala, valor.estante) : [], (v) => poner({ ...valor, balda: v }))}
    </div>);
}

/** Cambia el sitio de un ejemplar. */
export function MoverEjemplar({ ejemplar, onCerrar }: { ejemplar: Ejemplar; onCerrar: () => void }) {
  const [l, setL] = useState<Lugar>({ sala: ejemplar.sala, estante: ejemplar.estante, balda: ejemplar.balda });
  const sitios = useSitios();
  const accion = useAccion();
  return (
    <Modal titulo={`Ubicación de ${ejemplar.codigo}`} onCerrar={onCerrar} ancho="max-w-lg">
      <form onSubmit={async (e) => { e.preventDefault(); if (await accion(() => api.ubicar(ejemplar.id, l), "Ubicación guardada.")) onCerrar(); }}>
        <CamposLugar valor={l} poner={setL} sitios={sitios} autoFocus />
        <div className="flex justify-end gap-2 mt-5">
          <button type="button" className="btn-s" onClick={onCerrar}>Cancelar</button><button className="btn-p" disabled={!lugarValido(l, sitios)}>Guardar</button>
        </div>
      </form>
    </Modal>);
}

/** Se elige el sitio y se leen los libros que hay en él. */
export function ColocarLibros({ onCerrar }: { onCerrar: () => void }) {
  const [l, setL] = useLugar();
  const sitios = useSitios();
  const listo = hayLugar(l) && lugarValido(l, sitios);
  const [codigo, setCodigo] = useState("");
  const [hechos, setHechos] = useState<(Colocado & { n: number })[]>([]);
  const n = useRef(0);
  const entrada = useRef<HTMLInputElement>(null);
  // Al elegir la balda, el cursor pasa al campo del libro.
  useEffect(() => { if (listo) entrada.current?.focus(); }, [listo, l]);
  const accion = useAccion();
  const leer = async () => {
    const c = codigo.trim(); setCodigo("");
    if (c) await accion(async () => { const r = await api.colocar(c, l); setHechos((h) => [{ ...r, n: ++n.current }, ...h]); });
  };
  return (
    <Modal titulo="Colocar libros" onCerrar={onCerrar}>
      <p className="text-sm text-gray-600 mb-4">Elige una balda y lee la etiqueta o el ISBN de cada libro que hay en ella. Al pasar a otra balda, elígela en la lista y sigue leyendo.</p>
      <CamposLugar valor={l} poner={setL} sitios={sitios} />
      <Campo label="Libro" className="mt-4">
        <input className="campo text-lg" ref={entrada} value={codigo} disabled={!listo} placeholder={listo ? "Lee la etiqueta o el ISBN" : "Elige antes la ubicación"} aria-label="Código del libro"
          onChange={(e) => setCodigo(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); leer(); } }} />
      </Campo>
      <p className="text-sm text-gray-500 my-3" role="status">{hechos.length === 1 ? "1 libro colocado" : `${hechos.length} libros colocados`}</p>
      {hechos.length > 0 && (
        <ul className="panel divide-y divide-gray-200 text-sm max-h-72 overflow-y-auto">
          {hechos.map((h) => (
            <li key={h.n} className="flex items-center gap-3 px-3 py-2">
              <span className="tabular-nums text-xs text-gray-500">{h.codigo}</span>
              <span className="flex-1">{h.titulo}{h.antes && h.antes !== h.ahora && <span className="block text-xs text-gray-500">Antes: {h.antes}</span>}</span>
              <Chip color="verde">{h.ahora}</Chip>
            </li>))}
        </ul>)}
      <div className="flex justify-end mt-5"><button className="btn-p" onClick={onCerrar}>Terminar</button></div>
    </Modal>);
}
