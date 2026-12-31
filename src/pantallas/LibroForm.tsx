import { useEffect, useRef, useState } from "react";
import { Download, Search } from "lucide-react";
import { api, desdeCatalogo, FichaCatalogo, Libro, LIBRO_VACIO } from "../api";
import { Campo, Modal, useAccion } from "../ui";
import { CamposLugar, lugarValido, useLugar, useSitios } from "./Ubicacion";

interface Props { libro?: Libro; isbnInicial?: string; onCerrar: () => void; onGuardado: (id: number) => void; onExiste?: (id: number) => void }

export default function LibroForm({ libro, isbnInicial = "", onCerrar, onGuardado, onExiste }: Props) {
  const [l, setL] = useState<Libro>(libro ?? { ...LIBRO_VACIO, isbn: isbnInicial });
  const [n, setN] = useState(1);
  const [lugar, setLugar] = useLugar();
  const sitios = useSitios();
  const [ocupado, setOcupado] = useState(false);
  const [opciones, setOpciones] = useState<FichaCatalogo[]>([]);
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState("");
  const accion = useAccion();
  const refTitulo = useRef<HTMLInputElement>(null);
  const esNuevo = !libro;

  // Conserva lo que es propio de la biblioteca y no viene del catálogo.
  const usar = (f: FichaCatalogo) => setL((a) => ({ ...desdeCatalogo(f), id: a.id, isbn: f.isbn || a.isbn, notas: a.notas, signatura: a.signatura || f.cdu }));

  const buscarIsbn = async (codigo = l.isbn) => {
    if (!codigo.trim() || ocupado) return;
    setOcupado(true); setAviso(""); setOpciones([]);
    await accion(async () => {
      if (esNuevo) { const id = await api.libroPorCodigo(codigo); if (id && onExiste) { onExiste(id); return; } }
      const r = await api.buscarIsbn(codigo);
      if (r.length === 0) { setAviso("Ningún catálogo tiene este ISBN. Rellena los datos a mano."); refTitulo.current?.focus(); return; }
      usar(r[0]); setOpciones(r);
    });
    setOcupado(false);
  };
  const buscarTexto = async () => {
    if (ocupado) return;
    setOcupado(true); setAviso(""); setOpciones([]);
    await accion(async () => {
      const r = await api.buscarTexto(texto);
      if (r.length === 0) setAviso("Ningún catálogo tiene resultados para esa búsqueda.");
      setOpciones(r);
    });
    setOcupado(false);
  };
  const inicial = useRef(false);
  useEffect(() => { if (isbnInicial && !inicial.current) { inicial.current = true; buscarIsbn(isbnInicial); } }, []); // eslint-disable-line

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    await accion(async () => onGuardado(await api.guardarLibro(l, n, lugar)), esNuevo ? "Libro añadido." : "Cambios guardados.");
    setOcupado(false);
  };

  const campo = (k: keyof Libro, label: string, className = "", extra = {}) => (
    <Campo label={label} className={className}>
      <input className="campo" value={String(l[k] ?? "")} onChange={(e) => setL({ ...l, [k]: e.target.value })} {...extra} />
    </Campo>);

  return (
    <Modal titulo={esNuevo ? "Añadir libro" : "Editar libro"} onCerrar={onCerrar} ancho="max-w-3xl">
      <div className="bg-marca-50 rounded-lg p-4 mb-5 grid grid-cols-2 gap-4">
        <Campo label="ISBN (lee el código de barras)">
          <span className="flex gap-2">
            <input className="campo" autoFocus={esNuevo && !isbnInicial} value={l.isbn} onChange={(e) => setL({ ...l, isbn: e.target.value })}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); buscarIsbn(e.currentTarget.value); } }} />
            <button type="button" className="btn-p" disabled={ocupado || !l.isbn.trim()} onClick={() => buscarIsbn()}><Download className="w-4 h-4" />Descargar datos</button>
          </span>
        </Campo>
        <Campo label="O busca por título y autor">
          <span className="flex gap-2">
            <input className="campo" value={texto} onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); buscarTexto(); } }} />
            <button type="button" className="btn-s" disabled={ocupado || texto.trim().length < 3} onClick={buscarTexto}><Search className="w-4 h-4" />Buscar</button>
          </span>
        </Campo>
        {ocupado && <p className="col-span-2 text-sm text-gray-600" role="status">Consultando los catálogos…</p>}
        {aviso && <p className="col-span-2 text-sm text-amber-800" role="status">{aviso}</p>}
        {opciones.length > 0 && (
          <div className="col-span-2">
            <p className="text-sm text-gray-600 mb-1">{opciones.length === 1 ? `Datos de: ${opciones[0].fuente}` : `${opciones.length} resultados de ${opciones[0].fuente}. Pulsa uno para usar sus datos.`}</p>
            {opciones.length > 1 && (
              <ul className="panel max-h-44 overflow-y-auto divide-y divide-gray-200">
                {opciones.map((o, i) => (
                  <li key={i}><button type="button" onClick={() => usar(o)} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-100">
                    <span className="font-medium">{o.titulo}</span> <span className="text-gray-500">{[o.autores, o.editorial, o.anio, o.idioma, o.paginas].filter(Boolean).join(" · ")}</span>
                  </button></li>))}
              </ul>)}
          </div>)}
      </div>

      <form onSubmit={guardar} className="grid grid-cols-6 gap-4">
        {campo("titulo", "Título", "col-span-4", { required: true, ref: refTitulo })}
        {campo("signatura", "Signatura", "col-span-2")}
        {campo("subtitulo", "Subtítulo", "col-span-3")}
        {campo("autores", "Autores (separados por ;)", "col-span-3")}
        {campo("editorial", "Editorial", "col-span-2")}
        {campo("lugar", "Lugar", "col-span-2")}
        {campo("anio", "Año")}
        {campo("paginas", "Páginas")}
        {campo("coleccion", "Colección", "col-span-3")}
        {campo("idioma", "Idioma", "col-span-1")}
        {campo("cdu", "CDU", "col-span-2")}
        {campo("materias", "Materias", "col-span-6")}
        {esNuevo && <div className="col-span-6"><CamposLugar valor={lugar} poner={setLugar} sitios={sitios} /></div>}
        <Campo label="Notas" className="col-span-6"><textarea className="campo" rows={2} value={l.notas} onChange={(e) => setL({ ...l, notas: e.target.value })} /></Campo>
        <div className="col-span-6 flex items-end justify-end gap-2">
          {esNuevo && <Campo label="Ejemplares" className="w-24 mr-auto"><input type="number" min={1} max={100} className="campo" value={n} onChange={(e) => setN(Number(e.target.value))} /></Campo>}
          <button type="button" className="btn-s" onClick={onCerrar}>Cancelar</button>
          <button className="btn-p" disabled={ocupado || (esNuevo && !lugarValido(lugar, sitios))}>Guardar</button>
        </div>
      </form>
    </Modal>
  );
}
