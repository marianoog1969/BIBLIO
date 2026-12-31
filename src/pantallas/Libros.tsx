import { useEffect, useState } from "react";
import { Barcode, MapPin, Plus, Search, Tags } from "lucide-react";
import { api, Libro, Lugar, LUGAR_VACIO } from "../api";
import { Lectura } from "../App";
import { puede } from "../store/auth";
import { Cabecera, Chip, Recorte, useAccion, useDatos, Vacio } from "../ui";
import LibroForm from "./LibroForm";
import LibroFicha from "./LibroFicha";
import { ColocarLibros } from "./Ubicacion";
import AltaSerie from "./AltaSerie";
import { ImprimirEtiquetas } from "./Imprimir";

export default function Libros({ lectura }: { lectura: Lectura | null }) {
  const [q, setQ] = useState("");
  const [lugar, setLugar] = useState<Lugar | null>(null);
  const [datos, recargar] = useDatos(() => api.libros(q, lugar), [q, lugar], 200);
  const [sitios] = useDatos(api.sitios, [datos]);
  const [colocar, setColocar] = useState(false);
  const [ficha, setFicha] = useState<number | null>(null);
  const [nuevo, setNuevo] = useState<string | null>(null); // ISBN inicial, "" si es a mano
  const [serie, setSerie] = useState(false);
  const [etiquetas, setEtiquetas] = useState(false);
  const accion = useAccion();
  const editar = puede("libros.editar");

  useEffect(() => {
    if (!lectura) return;
    accion(async () => {
      const id = await api.libroPorCodigo(lectura.codigo);
      if (id) setFicha(id);
      else if (editar) setNuevo(lectura.codigo);
      else throw `El código ${lectura.codigo} no está en la biblioteca.`;
    });
  }, [lectura]); // eslint-disable-line

  return (
    <>
      <Cabecera titulo="Libros">
        {editar && <>
          <button className="btn-s" onClick={() => setEtiquetas(true)}><Tags className="w-4 h-4" />Etiquetas</button>
          <button className="btn-s" onClick={() => setColocar(true)}><MapPin className="w-4 h-4" />Colocar</button>
          <button className="btn-s" onClick={() => setSerie(true)}><Barcode className="w-4 h-4" />Alta en serie</button>
          <button className="btn-p" onClick={() => setNuevo("")}><Plus className="w-4 h-4" />Añadir libro</button>
        </>}
      </Cabecera>
      <div className="flex gap-3 mb-4">
      <div className="relative flex-1">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input className="campo pl-9" autoFocus value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar libros"
          onKeyDown={async (e) => { // con el cursor aquí, el lector también abre el libro
            if (e.key !== "Enter" || !q.trim()) return;
            const id = await api.libroPorCodigo(q).catch(() => null);
            if (id) { setFicha(id); setQ(""); }
            else if (editar && /^97[89]\d{10}(\d{2}|\d{5})?$/.test(q.replace(/[\s-]/g, ""))) { setNuevo(q.trim()); setQ(""); }
          }}
          placeholder="Título, autor, editorial, materia, signatura o ISBN. También puedes leer el código de barras." />
      </div>
      <select className="campo !w-64" aria-label="Filtrar por ubicación" value={lugar ? JSON.stringify(lugar) : ""} onChange={(e) => setLugar(e.target.value ? JSON.parse(e.target.value) : null)}>
        <option value="">Todas las ubicaciones</option>
        <option value={JSON.stringify(LUGAR_VACIO)}>Sin ubicar</option>
        {sitios?.map(({ sala, estante, balda, texto, ejemplares }) => <option key={texto} value={JSON.stringify({ sala, estante, balda })}>{texto} ({ejemplares})</option>)}
      </select>
      </div>
      <div className="panel overflow-hidden">
        {datos && (datos.total === 0
          ? <Vacio>{q || lugar ? "Ningún libro coincide con la búsqueda." : "Todavía no hay libros. Pulsa «Añadir libro» y lee el código de barras."}</Vacio>
          : <div className="overflow-x-auto"><table className="tabla">
              <thead><tr><th>Título</th><th>Autores</th><th>Editorial</th><th>Año</th><th>Signatura</th><th>Ubicación</th><th>Disponibles</th></tr></thead>
              <tbody>{datos.filas.map((l: Libro) => (
                <tr key={l.id} className="cursor-pointer" onClick={() => setFicha(l.id)}>
                  <td className="min-w-[11rem]"><button className="font-medium text-left hover:underline">{l.titulo}</button>{l.subtitulo && <span className="block text-xs text-gray-500">{l.subtitulo}</span>}</td>
                  <td>{l.autores}</td><td>{l.editorial}</td><td>{l.anio}</td><td>{l.signatura}</td><td className="min-w-[8rem]">{l.ubicaciones.map((u) => <span key={u} className="block">{u}</span>)}</td>
                  <td><Chip color={l.disponibles > 0 ? "verde" : l.total > 0 ? "ambar" : "gris"}>{l.total === 0 ? "Sin ejemplares" : `${l.disponibles} de ${l.total}`}</Chip></td>
                </tr>))}</tbody>
            </table></div>)}
        {datos && <Recorte mostradas={datos.filas.length} total={datos.total} />}
      </div>
      {ficha !== null && <LibroFicha id={ficha} onCerrar={() => { setFicha(null); recargar(); }} />}
      {nuevo !== null && <LibroForm key={nuevo} isbnInicial={nuevo} onCerrar={() => setNuevo(null)}
        onGuardado={() => { setNuevo(null); recargar(); }} onExiste={(id) => { setNuevo(null); setFicha(id); }} />}
      {etiquetas && <ImprimirEtiquetas onCerrar={() => setEtiquetas(false)} />}
      {colocar && <ColocarLibros onCerrar={() => { setColocar(false); recargar(); }} />}
      {serie && <AltaSerie onCerrar={() => { setSerie(false); recargar(); }} />}
    </>
  );
}
