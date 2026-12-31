// Alta en serie: se leen códigos seguidos y cada libro se descarga y se guarda solo.
import { useEffect, useRef, useState } from "react";
import { api, desdeCatalogo, Lugar } from "../api";
import { Chip, Modal, useAccion } from "../ui";
import LibroForm from "./LibroForm";
import { CamposLugar, lugarValido, useLugar, useSitios } from "./Ubicacion";

type Estado = "espera" | "buscando" | "guardado" | "existe" | "nada" | "error";
interface Fila { n: number; codigo: string; lugar: Lugar; estado: Estado; texto: string; id?: number }

export default function AltaSerie({ onCerrar }: { onCerrar: () => void }) {
  const [filas, setFilas] = useState<Fila[]>([]);
  const [codigo, setCodigo] = useState("");
  const [lugar, setLugar] = useLugar();
  const sitios = useSitios();
  const listo = sitios !== null && lugarValido(lugar, sitios);
  const [aMano, setAMano] = useState<Fila | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const cadena = useRef<Promise<void>>(Promise.resolve());
  const contador = useRef(0);
  const vivo = useRef(true);
  const accion = useAccion();
  // Al completar la ubicación, el cursor vuelve al campo del código.
  useEffect(() => { if (listo) entrada.current?.focus(); }, [listo, lugar]);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const poner = (n: number, c: Partial<Fila>) => setFilas((v) => v.map((f) => (f.n === n ? { ...f, ...c } : f)));

  const procesar = async (n: number, cod: string, lugar: Lugar) => {
    if (!vivo.current) return;
    poner(n, { estado: "buscando", texto: "Consultando los catálogos…" });
    try {
      const id = await api.libroPorCodigo(cod);
      if (id) { const f = await api.libro(id); poner(n, { estado: "existe", texto: f.libro.titulo, id }); return; }
      const [f] = await api.buscarIsbn(cod);
      if (!f) { poner(n, { estado: "nada", texto: "Ningún catálogo tiene este ISBN" }); return; }
      const nuevo = await api.guardarLibro(desdeCatalogo(f), 1, lugar);
      poner(n, { estado: "guardado", texto: [f.titulo, f.autores].filter(Boolean).join(" · "), id: nuevo });
    } catch (e) { poner(n, { estado: "error", texto: String(e) }); }
  };
  // Cada libro lleva el sitio que había al leerlo, aunque se cambie de balda con libros en cola.
  const encolar = (n: number, cod: string, sitio: Lugar) => { cadena.current = cadena.current.then(() => procesar(n, cod, sitio)); };
  const leer = () => {
    const cod = codigo.trim(); setCodigo("");
    if (!cod) return;
    const n = ++contador.current;
    setFilas((v) => [{ n, codigo: cod, lugar, estado: "espera", texto: "En cola" }, ...v]);
    encolar(n, cod, lugar);
  };

  if (aMano) return <LibroForm isbnInicial={aMano.codigo} onCerrar={() => setAMano(null)}
    onGuardado={(id) => { poner(aMano.n, { estado: "guardado", texto: "Rellenado a mano", id }); setAMano(null); }} />;

  const chip: Record<Estado, JSX.Element> = {
    espera: <Chip color="gris">En cola</Chip>, buscando: <Chip color="gris">Buscando</Chip>, guardado: <Chip color="verde">Guardado</Chip>,
    existe: <Chip color="ambar">Ya estaba</Chip>, nada: <Chip color="ambar">Sin datos</Chip>, error: <Chip color="rojo">Error</Chip>,
  };
  const pendientes = filas.filter((f) => f.estado === "espera" || f.estado === "buscando").length;
  return (
    <Modal titulo="Alta en serie" onCerrar={onCerrar} ancho="max-w-3xl">
      <p className="text-sm text-gray-600 mb-3">Lee los códigos de barras uno tras otro, sin esperar. Cada libro se descarga y se guarda con un ejemplar en la ubicación indicada.</p>
      <div className="mb-4"><CamposLugar valor={lugar} poner={setLugar} sitios={sitios} /></div>
      <input ref={entrada} disabled={!listo} className="campo text-lg" value={codigo} placeholder={listo ? "Lee un código de barras" : "Elige antes el estante y la balda"} aria-label="Código de barras"
        onChange={(e) => setCodigo(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); leer(); } }} />
      <p className="text-sm text-gray-500 my-3" role="status">Guardados: {filas.filter((f) => f.estado === "guardado").length}{pendientes > 0 && ` · Pendientes: ${pendientes}`}</p>
      {filas.length > 0 && (
        <ul className="panel divide-y divide-gray-200 text-sm max-h-80 overflow-y-auto">
          {filas.map((f) => (
            <li key={f.n} className="flex items-center gap-3 px-3 py-2">
              <span className="tabular-nums text-xs text-gray-500 w-28 shrink-0 truncate">{f.codigo}</span>
              <span className="flex-1">{f.texto}</span>
              {f.estado === "existe" && <button className="btn-m" onClick={() => { entrada.current?.focus(); accion(() => api.anadirEjemplares(f.id!, 1)).then((ok) => ok && poner(f.n, { estado: "guardado", texto: `${f.texto} (un ejemplar más)` })); }}>Añadir ejemplar</button>}
              {f.estado === "nada" && <button className="btn-m" onClick={() => setAMano(f)}>Rellenar a mano</button>}
              {f.estado === "error" && <button className="btn-m" onClick={() => { entrada.current?.focus(); encolar(f.n, f.codigo, f.lugar); }}>Reintentar</button>}
              {chip[f.estado]}
            </li>))}
        </ul>)}
      <div className="flex justify-end mt-5"><button className="btn-p" onClick={onCerrar} disabled={pendientes > 0}>Terminar</button></div>
    </Modal>
  );
}
