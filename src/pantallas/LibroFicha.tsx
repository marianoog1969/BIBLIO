import { useState } from "react";
import { api, Ejemplar, fecha } from "../api";
import { puede } from "../store/auth";
import { useConfirm } from "../store/confirm";
import { Chip, Modal, useAccion, useDatos } from "../ui";
import LibroForm from "./LibroForm";
import { ImprimirEtiquetas } from "./Imprimir";
import { MoverEjemplar } from "./Ubicacion";

export default function LibroFicha({ id, onCerrar }: { id: number; onCerrar: () => void }) {
  const [f, recargar] = useDatos(() => api.libro(id), [id]);
  const [editando, setEditando] = useState(false);
  const [etiquetas, setEtiquetas] = useState<Ejemplar | true | null>(null);
  const [mover, setMover] = useState<Ejemplar | null>(null);
  const { confirmar } = useConfirm();
  const accion = useAccion();
  if (!f) return null;
  const { libro: l, ejemplares } = f;
  if (editando) return <LibroForm libro={l} onCerrar={() => setEditando(false)} onGuardado={() => { setEditando(false); recargar(); }} />;

  if (etiquetas) return <ImprimirEtiquetas libro={id} ejemplar={etiquetas === true ? undefined : etiquetas} onCerrar={() => setEtiquetas(null)} />;

  if (mover) return <MoverEjemplar ejemplar={mover} onCerrar={() => { setMover(null); recargar(); }} />;

  const datos = [["Autores", l.autores], ["Publicación", [l.lugar, l.editorial, l.anio].filter(Boolean).join(", ")], ["Páginas", l.paginas],
    ["Colección", l.coleccion], ["Idioma", l.idioma], ["ISBN", l.isbn], ["CDU", l.cdu], ["Materias", l.materias],
    ["Notas", l.notas], ["Datos de", l.fuente]].filter((d) => d[1]);
  const estado = (e: Ejemplar) => e.vence !== null
    ? <Chip color="ambar">Prestado{e.lector ? ` a ${e.lector}` : ""} hasta el {fecha(e.vence)}</Chip>
    : e.estado === "activo" ? <Chip color="verde">Disponible</Chip> : <Chip color="gris">{e.estado === "baja" ? "De baja" : "Extraviado"}</Chip>;

  return (
    <Modal titulo={l.titulo} onCerrar={onCerrar}>
      {l.subtitulo && <p className="text-gray-500 -mt-2 mb-4">{l.subtitulo}</p>}
      <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5 text-sm mb-6">
        {datos.map(([t, v]) => <div key={t} className="contents"><dt className="text-gray-500">{t}</dt><dd className="whitespace-pre-line select-text">{v}</dd></div>)}
      </dl>
      <div className="flex items-center mb-2">
        <h3 className="font-bold mr-auto">Ejemplares</h3>
        {puede("libros.editar") && <button className="btn-m mr-2" onClick={() => setEtiquetas(true)}>Imprimir todas las etiquetas</button>}
        {puede("libros.editar") && <button className="btn-m" onClick={() => accion(() => api.anadirEjemplares(id, 1), "Ejemplar añadido.").then(recargar)}>Añadir ejemplar</button>}
      </div>
      <ul className="panel divide-y divide-gray-200 text-sm">
        {ejemplares.map((e) => (
          <li key={e.id} className="flex items-center gap-3 px-3 py-2">
            <span className="tabular-nums">{e.codigo}</span>
            <span className="flex-1 min-w-0"><span className="block">{e.ubicacion || <span className="text-gray-500">Sin ubicar</span>}</span>{estado(e)}</span>
            {puede("libros.editar") && e.estado === "activo" && <button className="btn-m" aria-label={`Imprimir etiqueta de ${e.codigo}`} onClick={() => setEtiquetas(e)}>Etiqueta</button>}
            {puede("libros.editar") && <button className="btn-m" aria-label={`Cambiar ubicación de ${e.codigo}`} onClick={() => setMover(e)}>Ubicación</button>}
            {puede("libros.editar") && e.vence === null && (
              <select className="campo !w-auto !py-1" aria-label={`Estado de ${e.codigo}`} value={e.estado}
                onChange={(ev) => accion(() => api.estadoEjemplar(e.id, ev.target.value)).then(recargar)}>
                <option value="activo">En uso</option><option value="extraviado">Extraviado</option><option value="baja">De baja</option>
              </select>)}
          </li>))}
      </ul>
      <div className="flex justify-end gap-2 mt-6">
        {puede("libros.eliminar") && <button className="btn-s mr-auto text-red-700" onClick={async () => {
          if (await confirmar(`¿Eliminar «${l.titulo}» y sus ejemplares? No se puede deshacer.`) && await accion(() => api.eliminarLibro(id), "Libro eliminado.")) onCerrar();
        }}>Eliminar</button>}
        {puede("libros.editar") && <button className="btn-s" onClick={() => setEditando(true)}>Editar</button>}
        <button className="btn-p" onClick={onCerrar}>Cerrar</button>
      </div>
    </Modal>
  );
}
