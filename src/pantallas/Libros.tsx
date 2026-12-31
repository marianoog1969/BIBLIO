import { useEffect, useState } from "react";
import { Barcode, MapPin, Plus, Search, Tags } from "lucide-react";
import { api, Libro, Lugar, LUGAR_VACIO } from "../api";
import { Lectura } from "../App";
import { puede } from "../store/auth";
import { Buscador, Recorte, useAccion, useDatos, Vacio } from "../ui";
import LibroForm from "./LibroForm";
import LibroFicha from "./LibroFicha";
import { ColocarLibros } from "./Ubicacion";
import AltaSerie from "./AltaSerie";
import { ImprimirEtiquetas } from "./Imprimir";

const FILTROS = [["", "Todos"], ["disponibles", "Disponibles"], ["prestados", "Prestados"]];

export default function Libros({ lectura }: { lectura: Lectura | null }) {
  const [q, setQ] = useState("");
  const [lugar, setLugar] = useState<Lugar | null>(null);
  const [situacion, setSituacion] = useState("");
  const [datos, recargar] = useDatos(() => api.libros(q, lugar, situacion), [q, lugar, situacion], 200);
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
      <h1 className="sr-only">Libros</h1>
      <div className="flex gap-3.5 mb-5">
        <Buscador icono={Search} autoFocus value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar libros" placeholder="Busca o lee un libro"
          onKeyDown={async (e) => { // con el cursor aquí, el lector también abre el libro
            if (e.key !== "Enter" || !q.trim()) return;
            const id = await api.libroPorCodigo(q).catch(() => null);
            if (id) { setFicha(id); setQ(""); }
            else if (editar && /^97[89]\d{10}(\d{2}|\d{5})?$/.test(q.replace(/[\s-]/g, ""))) { setNuevo(q.trim()); setQ(""); }
          }} />
        {editar && <button className="btn-g" onClick={() => setNuevo("")}><Plus className="w-5 h-5" />Añadir libro</button>}
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {FILTROS.map(([k, t]) => <button key={k} className="chip" aria-pressed={situacion === k} onClick={() => setSituacion(k)}>{t}{situacion === k && datos && <span className="opacity-70">{datos.total}</span>}</button>)}
        <select className="chip" aria-label="Filtrar por ubicación" value={lugar ? JSON.stringify(lugar) : ""} onChange={(e) => setLugar(e.target.value ? JSON.parse(e.target.value) : null)}>
        <option value="">Todas las ubicaciones</option>
        <option value={JSON.stringify(LUGAR_VACIO)}>Sin ubicar</option>
        {sitios?.map(({ sala, estante, balda, texto, ejemplares }) => <option key={texto} value={JSON.stringify({ sala, estante, balda })}>{texto} ({ejemplares})</option>)}
      </select>
        {editar && <span className="flex flex-wrap gap-2 ml-auto">
          <button className="chip" onClick={() => setEtiquetas(true)}><Tags className="w-4 h-4" />Etiquetas</button>
          <button className="chip" onClick={() => setColocar(true)}><MapPin className="w-4 h-4" />Colocar</button>
          <button className="chip" onClick={() => setSerie(true)}><Barcode className="w-4 h-4" />Alta en serie</button>
        </span>}
      </div>
      {datos && (datos.total === 0
        ? <Vacio>{q || lugar || situacion ? "Ningún libro coincide con la búsqueda." : "Todavía no hay libros. Pulsa «Añadir libro» y lee el código de barras."}</Vacio>
        : <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>Título</th><th>Autores</th><th>Signatura</th><th>Ubicación</th><th>Estado</th></tr></thead>
            <tbody>{datos.filas.map((l: Libro) => (
              <tr key={l.id} className="cursor-pointer" onClick={() => setFicha(l.id)}>
                <td className="min-w-[11rem]"><button className="font-semibold text-left hover:underline">{l.titulo}</button>{(l.subtitulo || l.editorial) && <span className="block text-gray-500">{l.subtitulo || [l.editorial, l.anio].filter(Boolean).join(", ")}</span>}</td>
                <td>{l.autores}</td><td>{l.signatura}</td><td className="min-w-[8rem]">{l.ubicaciones.map((u) => <span key={u} className="block">{u}</span>)}</td>
                <td className="whitespace-nowrap"><Estado l={l} /></td>
              </tr>))}</tbody>
          </table></div>)}
      {datos && <Recorte mostradas={datos.filas.length} total={datos.total} />}
      {ficha !== null && <LibroFicha id={ficha} onCerrar={() => { setFicha(null); recargar(); }} />}
      {nuevo !== null && <LibroForm key={nuevo} isbnInicial={nuevo} onCerrar={() => setNuevo(null)}
        onGuardado={() => { setNuevo(null); recargar(); }} onExiste={(id) => { setNuevo(null); setFicha(id); }} />}
      {etiquetas && <ImprimirEtiquetas onCerrar={() => setEtiquetas(false)} />}
      {colocar && <ColocarLibros onCerrar={() => { setColocar(false); recargar(); }} />}
      {serie && <AltaSerie onCerrar={() => { setSerie(false); recargar(); }} />}
    </>
  );
}

function Estado({ l }: { l: Libro }) {
  const [color, texto] = l.total === 0 ? ["bg-gray-400", "Sin ejemplares"] : l.disponibles === 0 ? ["bg-amber-500", "Prestado"] : ["bg-marca-500", l.total === 1 ? "Disponible" : `${l.disponibles} de ${l.total}`];
  return <span className="inline-flex items-center gap-2"><i className={`w-2 h-2 rounded-full ${color}`} />{texto}</span>;
}
